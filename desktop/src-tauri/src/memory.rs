// Memory of the running app for the status bar: this process, the Node engine it supervises, and every
// other descendant (on Windows the WebView2 browser/renderer processes). Windows reports each process's
// private working set, the figure Task Manager shows in its Memory column; macOS reports resident memory
// from ps, and its WebKit processes are not descendants of the app, so only the app and engine are counted.
use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProcessRow {
    pub pid: u32,
    pub parent: u32,
    pub bytes: u64,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct MemoryPart {
    /// shell (this window process), engine (Node and its children) or view (web content processes).
    pub part: &'static str,
    pub bytes: u64,
    pub processes: usize,
}

#[derive(Serialize, Debug, PartialEq, Eq)]
pub struct AppMemory {
    pub total_bytes: u64,
    pub parts: Vec<MemoryPart>,
}

fn subtree(rows: &[ProcessRow], root: u32) -> Vec<u32> {
    let mut members = vec![root];
    let mut index = 0;
    while index < members.len() {
        let parent = members[index];
        for row in rows {
            if row.parent == parent && row.pid != parent && !members.contains(&row.pid) {
                members.push(row.pid);
            }
        }
        index += 1;
    }
    members
}

/// Splits the process tree under `shell` into the shell itself, the engine subtree and the remaining view processes.
pub fn summarize(rows: &[ProcessRow], shell: u32, engine: Option<u32>) -> AppMemory {
    let bytes_of = |pid: u32| rows.iter().find(|row| row.pid == pid).map_or(0, |row| row.bytes);
    let all = subtree(rows, shell);
    let engine_members: Vec<u32> = engine
        .filter(|pid| all.contains(pid))
        .map(|pid| subtree(rows, pid))
        .unwrap_or_default();
    let view: Vec<u32> = all
        .iter()
        .copied()
        .filter(|pid| *pid != shell && !engine_members.contains(pid))
        .collect();
    let part = |part, members: &[u32]| MemoryPart {
        part,
        bytes: members.iter().map(|pid| bytes_of(*pid)).sum(),
        processes: members.len(),
    };
    let mut parts = vec![part("shell", &[shell])];
    if !engine_members.is_empty() {
        parts.push(part("engine", &engine_members));
    }
    if !view.is_empty() {
        parts.push(part("view", &view));
    }
    AppMemory {
        total_bytes: parts.iter().map(|part| part.bytes).sum(),
        parts,
    }
}

#[cfg(windows)]
pub fn processes() -> Result<Vec<ProcessRow>, String> {
    use std::ffi::c_void;
    type Handle = *mut c_void;
    const TH32CS_SNAPPROCESS: u32 = 0x2;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const INVALID_HANDLE_VALUE: Handle = -1isize as Handle;
    #[repr(C)]
    struct ProcessEntry {
        size: u32,
        usage: u32,
        pid: u32,
        heap: usize,
        module: u32,
        threads: u32,
        parent: u32,
        priority: i32,
        flags: u32,
        exe: [u16; 260],
    }
    /// PROCESS_MEMORY_COUNTERS_EX2 (Windows 10 21H2 and later adds the private working set).
    #[repr(C)]
    #[derive(Default)]
    struct Counters {
        size: u32,
        page_faults: u32,
        peak_working_set: usize,
        working_set: usize,
        quota_peak_paged: usize,
        quota_paged: usize,
        quota_peak_non_paged: usize,
        quota_non_paged: usize,
        pagefile: usize,
        peak_pagefile: usize,
        private_usage: usize,
        private_working_set: usize,
        shared_commit: u64,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> Handle;
        fn Process32FirstW(snapshot: Handle, entry: *mut ProcessEntry) -> i32;
        fn Process32NextW(snapshot: Handle, entry: *mut ProcessEntry) -> i32;
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
        fn K32GetProcessMemoryInfo(process: Handle, counters: *mut Counters, size: u32) -> i32;
        fn CloseHandle(handle: Handle) -> i32;
    }
    // Older systems reject the EX2 size: fall back to the classic counters and the full working set.
    fn memory(pid: u32) -> u64 {
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if process.is_null() {
                return 0;
            }
            let mut counters = Counters::default();
            let full = std::mem::size_of::<Counters>() as u32;
            counters.size = full;
            let bytes = if K32GetProcessMemoryInfo(process, &mut counters, full) != 0 {
                counters.private_working_set as u64
            } else {
                let classic = 72; // PROCESS_MEMORY_COUNTERS on 64-bit
                let mut fallback = Counters { size: classic, ..Counters::default() };
                if K32GetProcessMemoryInfo(process, &mut fallback, classic) != 0 {
                    fallback.working_set as u64
                } else {
                    0
                }
            };
            CloseHandle(process);
            bytes
        }
    }
    let mut rows = Vec::new();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE || snapshot.is_null() {
            return Err("process snapshot unavailable".into());
        }
        let mut entry: ProcessEntry = std::mem::zeroed();
        entry.size = std::mem::size_of::<ProcessEntry>() as u32;
        let mut more = Process32FirstW(snapshot, &mut entry) != 0;
        while more {
            rows.push(ProcessRow { pid: entry.pid, parent: entry.parent, bytes: 0 });
            more = Process32NextW(snapshot, &mut entry) != 0;
        }
        CloseHandle(snapshot);
    }
    // Only the app's own tree is opened for memory counters.
    let own = subtree(&rows, std::process::id());
    for row in rows.iter_mut().filter(|row| own.contains(&row.pid)) {
        row.bytes = memory(row.pid);
    }
    Ok(rows)
}

#[cfg(target_os = "macos")]
pub fn processes() -> Result<Vec<ProcessRow>, String> {
    let output = std::process::Command::new("/bin/ps")
        .args(["-axo", "pid=,ppid=,rss="])
        .output()
        .map_err(|_| "ps unavailable".to_string())?;
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| {
            let mut fields = line.split_whitespace().map(str::parse::<u64>);
            match (fields.next(), fields.next(), fields.next()) {
                (Some(Ok(pid)), Some(Ok(parent)), Some(Ok(kib))) => Some(ProcessRow {
                    pid: pid as u32,
                    parent: parent as u32,
                    bytes: kib * 1024,
                }),
                _ => None,
            }
        })
        .collect())
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn processes() -> Result<Vec<ProcessRow>, String> {
    Err("memory reporting is not available on this platform".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn row(pid: u32, parent: u32, mib: u64) -> ProcessRow {
        ProcessRow { pid, parent, bytes: mib << 20 }
    }
    #[test]
    fn splits_shell_engine_and_view_processes() {
        let rows = [
            row(1, 0, 900),  // unrelated parent of the app
            row(10, 1, 40),  // shell
            row(20, 10, 120), // node engine
            row(21, 20, 8),  // git started by the engine
            row(30, 10, 60), // webview browser
            row(31, 30, 150), // webview renderer
            row(40, 1, 500), // unrelated sibling
        ];
        let memory = summarize(&rows, 10, Some(20));
        assert_eq!(memory.total_bytes, (40 + 120 + 8 + 60 + 150) << 20);
        assert_eq!(
            memory.parts,
            vec![
                MemoryPart { part: "shell", bytes: 40 << 20, processes: 1 },
                MemoryPart { part: "engine", bytes: 128 << 20, processes: 2 },
                MemoryPart { part: "view", bytes: 210 << 20, processes: 2 },
            ]
        );
    }
    #[test]
    fn engine_outside_the_tree_is_not_counted() {
        let rows = [row(10, 1, 40), row(99, 1, 300)];
        let memory = summarize(&rows, 10, Some(99));
        assert_eq!(memory.total_bytes, 40 << 20);
        assert_eq!(memory.parts.len(), 1);
    }
    #[test]
    fn reused_parent_ids_do_not_loop() {
        let rows = [row(10, 11, 1), row(11, 10, 2)];
        assert_eq!(summarize(&rows, 10, None).total_bytes, 3 << 20);
    }
    #[cfg(windows)]
    #[test]
    fn current_process_reports_memory() {
        let rows = processes().unwrap();
        let own = rows.iter().find(|row| row.pid == std::process::id()).unwrap();
        assert!(own.bytes > 0);
    }
}
