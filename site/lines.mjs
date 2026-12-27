// Line breaks for reading: text that does not fit on one line of the page breaks between sentences. A line takes as many
// whole sentences as it holds, so a sentence is cut only when it is longer than a line by itself. On a narrow window these
// breaks are off (.fit in styles.css) and the text wraps as usual.
const WIDTH = [[/[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/u, 1], [/[\uac00-\ud7a3]/u, 0.87], [/[A-Z0-9%&@]/, 0.63], [/[ .,:;'’!|·()ijltfr-]/, 0.29]];
const plain = html => html.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '&').replace(/\s+/g, ' ').trim();
/** How wide a text is, in em, close enough to tell one line from two. */
export const ems = html => [...plain(html)].reduce((sum, char) => sum + (WIDTH.find(([set]) => set.test(char))?.[1] ?? 0.54), 0);

// A full stop with a space after it (none in Japanese). A stop at the end of a bold opening keeps the line going.
const END = /(?<![ap]\.m|e\.g|i\.e)([.?!][)"”’]?)\s+(?=[^\sa-z(])|(。)(?=[^」）』\s<]|<[^/b])/gu;
export function sentences(html, fit) {
  if (html.includes('class="fit"')) return html;
  return html.split('<br>').map(line => {
    if (ems(line) <= fit) return line;
    const lines = [];
    for (const part of line.trim().replace(END, '$1$2\n\n').split('\n\n')) {
      const joined = lines.length ? `${lines.at(-1)}${/。$/.test(lines.at(-1)) ? '' : ' '}${part}` : part;
      if (lines.length && ems(joined) <= fit) lines[lines.length - 1] = joined;
      else lines.push(part);
    }
    return lines.map((text, i) => i === lines.length - 1 ? text : `${text}${/。$/.test(text) ? '' : ' '}<br class="fit">`).join('');
  }).join('<br>');
}

// "25%에는", "0.7–1.2레벨", "77–82%" and "골드 3까지" stay in one piece: a browser may break a line after the per cent sign, the dash or the space.
const RANGE = /(?:브론즈|실버|골드|플래티넘|다이아|Bronze|Silver|Gold|Platinum|Diamond) \d(?:–\d)?[가-힣]*|[\d.,–±]+%p?[가-힣]+|\d[\d.,]*–\d[\d.,]*(?:%p?)?[가-힣]*/g;
const percent = html => html.replace(/(^|>)([^<]+)/g, (whole, tag, text) => tag + text.replace(RANGE, '<span class="nobr">$&</span>'));

// What one line holds, in em of its own text size, at the full width of the content column.
const FIT = [[/<p>([^]*?)<\/p>/g, 54], [/<li>([^]*?)<\/li>/g, 53], [/<dd>([^]*?)<\/dd>/g, 44], [/<p class="figure-note">([^]*?)<\/p>/g, 54], [/<p class="section-lead">([^]*?)<\/p>/g, 51],
  [/<p class="lead">([^]*?)<\/p>/g, 43]];
const BLOCK = /<(p|ul|ol|dl|div|img|span>|button|table)/;
export function readable(html) {
  return FIT.reduce((text, [pattern, fit]) => text.replace(pattern, (whole, inner) => BLOCK.test(inner) ? whole
    : whole.replace(inner, () => percent(sentences(inner, fit)))), html)
    .replace(/<ul class="points">[^]*?<\/ul>/g, percent); // points already have one sentence group a line
}
