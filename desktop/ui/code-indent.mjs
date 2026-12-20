// Code typing help in the workspace editor, for Python, C++, Java and JavaScript: in a fenced block of a daily log
// (```py, ```cpp, ```java, ```js) or in a .py/.cpp/.java/.js file. Typed code is pasted into the judge as is, so the editor keeps the indentation:
// - Enter keeps the line's indentation, one level more after `:` (Python) or an opening `{`, `(`, `[` (C++/Java/JS);
//   between `{` and `}` the closing brace goes on its own line.
// - Typing `}` on a blank line moves it back one level, or steps onto the `}` already waiting on the next line.
// - Tab / Shift-Tab indent / unindent by one level (4 spaces; a Tab key never leaves the editor).
// - Brackets and quotes close themselves; typing the closing one over an auto-inserted one steps past it.
// Outside code (Markdown prose) Enter and typing behave as before.
import { EditorSelection } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

export const UNIT = '    ';
const LANGS = { py: 'python', python: 'python', python3: 'python', cpp: 'cpp', 'c++': 'cpp', cc: 'cpp', c: 'cpp', js: 'js', javascript: 'js', node: 'js', mjs: 'js',
  java: 'java' };
const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };

/** The code language at a line: the fence it sits in, or the file's own language; null in prose. */
export function codeLanguage(lines, lineIndex, file = '') {
  const own = LANGS[(file.split('.').pop() ?? '').toLowerCase()];
  if (own && !file.endsWith('.md')) return own;
  let lang = null, open = false;
  for (let i = 0; i < lineIndex; i++) {
    const m = /^\s*(```|~~~)\s*([\w+#-]*)/.exec(lines[i]);
    if (m) { open = !open; lang = open ? (LANGS[m[2].toLowerCase()] ?? 'text') : null; }
  }
  return open ? lang : null;
}

/** Indentation for the line after `before` (the text left of the cursor on the current line). */
export function nextIndent(before, lang) {
  const base = /^\s*/.exec(before)[0];
  const code = lang === 'python' ? before.replace(/#.*$/, '') : before.replace(/\/\/.*$/, '');
  const end = code.trimEnd().slice(-1);
  const opens = lang === 'python' ? end === ':' || '([{'.includes(end) && end !== '' : '{(['.includes(end) && end !== '';
  return opens ? base + UNIT : base;
}

let currentFile = () => '';
/** The editor tells this module which file is open (setText). */
export function codeIndentFile(getter) { currentFile = getter; }

function langAt(state, pos) {
  const line = state.doc.lineAt(pos), lines = [];
  for (let n = 1; n < line.number; n++) lines.push(state.doc.line(n).text);
  return codeLanguage(lines, line.number - 1, currentFile());
}

function enter(view) {
  const { state } = view, range = state.selection.main;
  if (!range.empty) return false;
  const lang = langAt(state, range.head);
  if (!lang || lang === 'text') return false;
  const line = state.doc.lineAt(range.head), before = line.text.slice(0, range.head - line.from), after = line.text.slice(range.head - line.from);
  const indent = nextIndent(before, lang), base = /^\s*/.exec(before)[0];
  // `{|}` → the closing brace on its own line, the cursor on the indented line between
  if (lang !== 'python' && /[{([]\s*$/.test(before) && /^\s*[})\]]/.test(after)) {
    const insert = '\n' + indent + '\n' + base;
    view.dispatch({ changes: { from: range.head, to: range.head + (/^\s*/.exec(after)[0].length), insert },
      selection: { anchor: range.head + 1 + indent.length }, scrollIntoView: true, userEvent: 'input' });
    return true;
  }
  const trimmed = after.replace(/^\s+/, '');
  view.dispatch({ changes: { from: range.head, to: range.head + (after.length - trimmed.length), insert: '\n' + indent },
    selection: { anchor: range.head + 1 + indent.length }, scrollIntoView: true, userEvent: 'input' });
  return true;
}

function shiftLines(view, dir) {
  const { state } = view, lines = new Set();
  for (const r of state.selection.ranges) for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n);
  const changes = [];
  for (const n of lines) {
    const line = state.doc.line(n);
    if (dir > 0) changes.push({ from: line.from, insert: UNIT });
    else { const lead = /^ {1,4}|^\t/.exec(line.text); if (lead) changes.push({ from: line.from, to: line.from + lead[0].length }); }
  }
  if (changes.length) view.dispatch({ changes, userEvent: dir > 0 ? 'input.indent' : 'delete.dedent' });
  return true;
}

function tab(view) {
  const { state } = view, range = state.selection.main;
  if (state.selection.ranges.some(r => !r.empty) || state.selection.ranges.length > 1) return shiftLines(view, 1);
  // to the next multiple of four columns
  const col = range.head - state.doc.lineAt(range.head).from, pad = UNIT.slice(col % UNIT.length);
  view.dispatch({ changes: { from: range.head, insert: pad }, selection: { anchor: range.head + pad.length }, userEvent: 'input' });
  return true;
}

/** Typing: brackets and quotes close themselves in code; `}` on a blank line unindents; a closing char steps over. */
const typing = EditorView.inputHandler.of((view, from, to, text) => {
  if (text.length !== 1 || view.composing) return false;
  const { state } = view, lang = langAt(state, from);
  if (!lang || lang === 'text') return false;
  const next = state.doc.sliceString(to, to + 1), prev = state.doc.sliceString(from - 1, from);
  if (from === to && ')]}"\''.includes(text) && next === text) { view.dispatch({ selection: { anchor: to + 1 }, userEvent: 'input' }); return true; }
  if (text === '}' && lang !== 'python') {
    const line = state.doc.lineAt(from), before = line.text.slice(0, from - line.from);
    if (/^\s*$/.test(before) && line.text.trim() === '' && line.number < state.doc.lines) {
      // the brace typed by hand when one was already placed below (`{` closed itself): step onto that one
      const below = state.doc.line(line.number + 1);
      if (below.text.trim() === '}') {
        view.dispatch({ changes: { from: line.from, to: below.from }, selection: { anchor: line.from + below.text.indexOf('}') + 1 }, userEvent: 'input' });
        return true;
      }
    }
    if (/^\s+$/.test(before)) {
      const keep = before.slice(0, Math.max(0, before.length - UNIT.length));
      view.dispatch({ changes: { from: line.from, to, insert: keep + '}' }, selection: { anchor: line.from + keep.length + 1 }, userEvent: 'input' });
      return true;
    }
  }
  const close = PAIRS[text];
  if (!close) return false;
  if ((text === '"' || text === "'") && /\w/.test(prev)) return false;  // don't, it's, x'
  if (from === to && next && !/[\s)\]},;:]/.test(next)) return false;  // only before a gap or a closer
  const selected = state.doc.sliceString(from, to);
  view.dispatch({ changes: { from, to, insert: text + selected + close }, selection: EditorSelection.range(from + 1, from + 1 + selected.length), userEvent: 'input' });
  return true;
});

/** Backspace between an auto pair `(|)` removes both; on leading spaces it removes one level. */
function backspace(view) {
  const { state } = view, range = state.selection.main;
  if (!range.empty || !langAt(state, range.head)) return false;
  const pair = state.doc.sliceString(range.head - 1, range.head + 1);
  if (['()', '[]', '{}', '""', "''"].includes(pair)) { view.dispatch({ changes: { from: range.head - 1, to: range.head + 1 }, userEvent: 'delete' }); return true; }
  const line = state.doc.lineAt(range.head), before = line.text.slice(0, range.head - line.from);
  if (before.length >= UNIT.length && /^ +$/.test(before)) {
    const cut = before.length % UNIT.length || UNIT.length;
    view.dispatch({ changes: { from: range.head - cut, to: range.head }, userEvent: 'delete' });
    return true;
  }
  return false;
}

/** The editor extension: put it before the default keymap. */
export function codeIndent() {
  return [keymap.of([{ key: 'Enter', run: enter }, { key: 'Tab', run: tab, shift: view => shiftLines(view, -1) }, { key: 'Backspace', run: backspace }]), typing];
}
