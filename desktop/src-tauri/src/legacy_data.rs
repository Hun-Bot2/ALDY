//! Versions before 0.1.0 kept app data under the old identifier's folder. On first start of
//! the renamed app it is copied (not moved) to the new folder, so the old folder stays as a backup.
use std::{fs, io, path::Path};

const LEGACY_DIR: &str = "local.algorithm-mastery.da0.tauri";

pub fn migrate(data: &Path) -> io::Result<bool> {
    let Some(parent) = data.parent() else { return Ok(false) };
    let legacy = parent.join(LEGACY_DIR);
    if data.exists() || !legacy.is_dir() {
        return Ok(false);
    }
    let staging = parent.join(format!(".{}-migrating", data.file_name().and_then(|n| n.to_str()).unwrap_or("aldy")));
    if staging.exists() {
        fs::remove_dir_all(&staging)?;
    }
    copy_tree(&legacy, &staging)?;
    fs::rename(&staging, data)?;
    Ok(true)
}

fn copy_tree(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for item in fs::read_dir(from)? {
        let item = item?;
        let kind = item.file_type()?;
        let target = to.join(item.file_name());
        // Session sockets and locks belong to a running process and are recreated on start.
        if item.file_name() == "native-session" {
            continue;
        }
        if kind.is_dir() {
            copy_tree(&item.path(), &target)?;
        } else if kind.is_file() {
            fs::copy(item.path(), &target)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn copies_once_and_keeps_the_legacy_folder() {
        let root = std::env::temp_dir().join(format!("aldy-migrate-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let legacy = root.join(LEGACY_DIR);
        fs::create_dir_all(legacy.join("drafts")).unwrap();
        fs::create_dir_all(legacy.join("native-session")).unwrap();
        fs::write(legacy.join("learner.sqlite3"), b"db").unwrap();
        fs::write(legacy.join("drafts/a.md"), b"draft").unwrap();
        let data = root.join("dev.hun-bot.aldy");
        assert!(migrate(&data).unwrap());
        assert_eq!(fs::read(data.join("learner.sqlite3")).unwrap(), b"db");
        assert_eq!(fs::read(data.join("drafts/a.md")).unwrap(), b"draft");
        assert!(!data.join("native-session").exists());
        assert!(legacy.join("learner.sqlite3").exists());
        fs::write(data.join("learner.sqlite3"), b"newer").unwrap();
        assert!(!migrate(&data).unwrap());
        assert_eq!(fs::read(data.join("learner.sqlite3")).unwrap(), b"newer");
        let _ = fs::remove_dir_all(&root);
    }
}
