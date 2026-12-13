/** Calm editor look for the code workspace: muted syntax colours (CSS variables, light/dark) and a small
 * Markdown mode that also colours fenced code, so a daily solve log does not read as one block of grey text. */
import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

const KEYWORDS = new Set(('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield None True False '
  + 'auto bool case char const constexpr do double enum false float int long namespace nullptr private public return short signed sizeof static struct switch template this true typedef typename unsigned using vector void').split(' '));

const markdown = StreamLanguage.define({
  name: 'aldy-markdown',
  startState: () => ({ fence: false, afterDef: false }),
  copyState: s => ({ ...s }),
  token(stream, state) {
    if (stream.sol() && stream.match(/^\s*(```|~~~)/)) { state.fence = !state.fence; stream.skipToEnd(); return 'meta'; }
    if (state.fence) return code(stream, state);
    if (stream.sol() && stream.match(/^#{1,6}\s.*$/)) return 'heading';
    if (stream.match(/^https?:\/\/[^\s|)>]+/)) return 'link';
    if (stream.match(/^\|/) || stream.match(/^-{3,}/)) return 'punctuation';
    if (stream.match(/^`[^`]*`/)) return 'monospace';
    if (stream.match(/^\*\*[^*]+\*\*/)) return 'strong';
    if (stream.match(/^\b[a-z_]+:(?=\s)/)) return 'propertyName';
    stream.next(); stream.eatWhile(/[^|`*h#\s:-]/); return null;
  },
  languageData: { commentTokens: { block: { open: '<!--', close: '-->' } } },
});

function code(stream, state) {
  if (stream.eatSpace()) return null;
  if (stream.match(/^(#|\/\/).*/)) return 'comment';
  if (stream.match(/^("""|'''|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)/)) return 'string';
  if (stream.match(/^\d[\d_]*(\.\d+)?/)) return 'number';
  const word = stream.match(/^[A-Za-z_]\w*/);
  if (word) {
    const w = word[0];
    if (state.afterDef) { state.afterDef = false; return 'def'; }
    if (w === 'def' || w === 'class') { state.afterDef = true; return 'keyword'; }
    return KEYWORDS.has(w) ? 'keyword' : null;
  }
  stream.next(); return null;
}

const style = HighlightStyle.define([
  { tag: t.heading, class: 'tok-heading' },
  { tag: [t.link, t.url], class: 'tok-link' },
  { tag: [t.meta, t.punctuation, t.separator, t.bracket], class: 'tok-muted' },
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword, t.bool, t.null, t.self], class: 'tok-keyword' },
  { tag: [t.string, t.special(t.string)], class: 'tok-string' },
  { tag: [t.number, t.integer, t.float], class: 'tok-number' },
  { tag: [t.comment, t.lineComment, t.blockComment], class: 'tok-comment' },
  { tag: [t.definition(t.variableName), t.function(t.definition(t.variableName)), t.definition(t.className)], class: 'tok-def' },
  { tag: [t.monospace, t.propertyName], class: 'tok-prop' },
  { tag: t.strong, class: 'tok-strong' },
]);

export const markdownLanguage = () => markdown;
export const editorHighlighting = () => syntaxHighlighting(style);
