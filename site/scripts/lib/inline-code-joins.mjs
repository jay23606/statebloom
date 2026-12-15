// Finds words joined to adjacent inline code in the docs site's build output: `from<code>x</code>are`
// in a built page, or from`x`are in a Markdown mirror or llms-full.txt. A word and an inline
// code element are separate words; no space between them reads as one run of text.
// Pure functions over text; scripts/check-docs-site-inline-code-joins.mjs does the file I/O.
//
// A plural suffix written on purpose is not a join: `</code>s` / `` `Result`s `` followed by a
// non-letter (`Results`, `ReadonlySignals`).

const WORD_CHAR = /[\p{L}\p{N}]/u;

/** Whether the character after an inline code element joins it to a word. */
function joinsAfter(text, index) {
  const char = text[index];
  if (char === undefined || !WORD_CHAR.test(char)) return false;
  const isPluralSuffix = char === 's' && !WORD_CHAR.test(text[index + 1] ?? '');
  return !isPluralSuffix;
}

function joinsBefore(text, index) {
  const char = text[index - 1];
  return char !== undefined && WORD_CHAR.test(char);
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

function snippet(text, from, to) {
  return text
    .slice(Math.max(0, from - 24), Math.min(text.length, to + 24))
    .replaceAll(/\s+/g, ' ')
    .trim();
}

/** Blanks `<script>`, `<style>` and comments but keeps every newline, so line numbers still hold. */
function maskNonContent(html) {
  return html.replaceAll(
    /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/gi,
    (whole) => whole.replaceAll(/[^\n]/g, ' ')
  );
}

/** Joins in built HTML: `</code>` followed by a word character, or a word character before `<code>`. */
export function findHtmlJoins(html) {
  const text = maskNonContent(html);
  const found = [];
  for (const match of text.matchAll(/<\/code>/gi)) {
    const end = match.index + match[0].length;
    if (joinsAfter(text, end)) {
      found.push({ line: lineOf(text, match.index), kind: 'after-code', text: snippet(html, match.index, end) });
    }
  }
  for (const match of text.matchAll(/<code\b[^>]*>/gi)) {
    if (joinsBefore(text, match.index)) {
      found.push({ line: lineOf(text, match.index), kind: 'before-code', text: snippet(html, match.index, match.index + match[0].length) });
    }
  }
  return found.sort((a, b) => a.line - b.line);
}

/** Splits Markdown into prose runs (blank-line separated, fenced blocks removed) with their start offsets. */
function proseRuns(markdown) {
  const runs = [];
  let fence = null;
  let current = null;
  let offset = 0;
  const flush = () => {
    if (current) runs.push(current);
    current = null;
  };
  for (const line of markdown.split('\n')) {
    // A backtick fence's info string holds no backtick, so a line that opens with a code span is prose.
    const opener = line.match(/^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/);
    if (fence) {
      if (opener && opener[1][0] === fence.char && opener[1].length >= fence.length && line.trim() === opener[1]) fence = null;
    } else if (opener) {
      flush();
      fence = { char: opener[1][0], length: opener[1].length };
    } else if (line.trim() === '') {
      flush();
    } else if (!/^( {4}|\t)/.test(line) || current) {
      current ??= { start: offset, text: '' };
      current.text += `${line}\n`;
    }
    offset += line.length + 1;
  }
  flush();
  return runs;
}

/** Code spans in one prose run, by CommonMark's rule: a backtick run closes at the next run of equal length. */
function* codeSpans(text) {
  let i = 0;
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] !== '`') {
      i += 1;
      continue;
    }
    let length = 1;
    while (text[i + length] === '`') length += 1;
    let search = i + length;
    let close = -1;
    while (search < text.length) {
      const next = text.indexOf('`', search);
      if (next === -1) break;
      let run = 1;
      while (text[next + run] === '`') run += 1;
      if (run === length) {
        close = next;
        break;
      }
      search = next + run;
    }
    if (close === -1) {
      i += length;
      continue;
    }
    yield { start: i, end: close + length };
    i = close + length;
  }
}

/** Joins in Markdown: a word character directly before or after an inline code span. */
export function findMarkdownJoins(markdown) {
  const found = [];
  for (const run of proseRuns(markdown)) {
    for (const { start, end } of codeSpans(run.text)) {
      const kind = joinsBefore(run.text, start) ? 'before-code' : joinsAfter(run.text, end) ? 'after-code' : null;
      if (kind) {
        found.push({
          line: lineOf(markdown, run.start + start),
          kind,
          text: snippet(run.text, start, end),
        });
      }
    }
  }
  return found.sort((a, b) => a.line - b.line);
}
