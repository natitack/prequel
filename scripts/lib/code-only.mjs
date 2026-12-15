/** Blanks the comments out of a source file, so a guard asserts on code, not prose about it. */

/**
 * A `#` opens a comment only after a blank, as in YAML and shell. Backticks quote, as in
 * workflow JS, so a `#` inside a template literal is content.
 */
function hashComments(text) {
  return text
    .split('\n')
    .map((line) => {
      let quote = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote !== null) {
          if (ch === quote && line[i - 1] !== '\\') quote = null;
        } else if (ch === '"' || ch === "'" || ch === '`') {
          quote = ch;
        } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
          return line.slice(0, i).trimEnd();
        }
      }
      return line;
    })
    .join('\n');
}

// What ends a run of plain text in each state: a run is copied whole, not a character at a time.
const STOPS = {
  code: /[`}"'/]/g,
  template: /[\\$`]/g,
  '"': /[\n\\"]/g,
  "'": /[\n\\']/g,
};

function stopFrom(state, text, from) {
  const re = STOPS[state];
  re.lastIndex = from;
  return re.exec(text)?.index ?? text.length;
}

/** Regex literals are not tracked: a `//` or `/*` inside one reads as a comment. */
function slashComments(text) {
  const parts = [];
  let i = 0;
  // A stack, since a template literal can nest another: counting backticks inverts the parity.
  const stack = ['code'];
  let quote = null;
  const copy = (to) => {
    parts.push(text.slice(i, to));
    i = to;
  };
  // The whitespace before a trailing comment goes too, so `js` and `yaml` agree.
  const trimEnd = () => {
    while (parts.length > 0) {
      const last = parts[parts.length - 1];
      let end = last.length;
      while (end > 0 && (last[end - 1] === ' ' || last[end - 1] === '\t')) end -= 1;
      if (end > 0) {
        parts[parts.length - 1] = last.slice(0, end);
        return;
      }
      parts.pop();
    }
  };

  while (i < text.length) {
    if (quote !== null) {
      copy(stopFrom(quote, text, i));
      if (i >= text.length) break;
      // A newline ends a string state, so an apostrophe in a regex literal cannot swallow the file.
      if (text[i] !== '\\') quote = null;
      copy(Math.min(i + (text[i] === '\\' ? 2 : 1), text.length));
      continue;
    }

    if (stack[stack.length - 1] === 'template') {
      copy(stopFrom('template', text, i));
      if (i >= text.length) break;
      const ch = text[i];
      if (ch === '\\') copy(Math.min(i + 2, text.length));
      else if (ch === '$' && text[i + 1] === '{') {
        stack.push('code');
        copy(i + 2);
      } else {
        if (ch === '`') stack.pop();
        copy(i + 1);
      }
      continue;
    }

    copy(stopFrom('code', text, i));
    if (i >= text.length) break;
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '`') stack.push('template');
    else if (ch === '}' && stack.length > 1) stack.pop();
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '/' && next === '/') {
      trimEnd();
      const newline = text.indexOf('\n', i);
      i = newline === -1 ? text.length : newline;
      continue;
    } else if (ch === '/' && next === '*') {
      const close = text.indexOf('*/', i + 2);
      const to = close === -1 ? text.length : close + 2;
      parts.push(text.slice(i, to).replace(/[^\n]/g, ''));
      i = to;
      continue;
    }
    copy(i + 1);
  }
  return parts.join('');
}

/**
 * A workflow is YAML embedding JavaScript. Its JS half is line-leading `//` only, since a full pass
 * would eat the tail of an unquoted `https://` in a `run:` body.
 */
function workflowComments(text) {
  return hashComments(text)
    .split('\n')
    .map((line) => (line.trim().startsWith('//') ? '' : line))
    .join('\n');
}

/** HTML comments, which are the only kind markdown has. Newlines survive. */
function htmlComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ''));
}

const SCANNERS = {
  yaml: hashComments,
  shell: hashComments,
  workflow: workflowComments,
  js: slashComments,
  md: htmlComments,
};

export const LANGUAGES = Object.freeze(Object.keys(SCANNERS).sort());

/**
 * An unknown `lang` throws: returning the text unchanged would let a guard measure prose.
 */
export function codeOnly(text, lang) {
  const scan = SCANNERS[lang];
  if (scan === undefined) {
    throw new Error(
      `codeOnly: unknown language ${JSON.stringify(lang)} — expected one of ${LANGUAGES.join(', ')}`
    );
  }
  return scan(String(text));
}

/**
 * `.yml` resolves to `yaml`, not `workflow`: `workflow` also drops `//` lines, which may be prose.
 */
export function codeOnlyFor(text, file) {
  if (/\.ya?ml$/.test(file)) return codeOnly(text, 'yaml');
  if (/\.(mjs|cjs|js|ts|mts|cts|tsx|jsx)$/.test(file)) return codeOnly(text, 'js');
  if (/\.md$/.test(file)) return codeOnly(text, 'md');
  if (/\.(sh|bash)$/.test(file)) return codeOnly(text, 'shell');
  throw new Error(`codeOnly: no language for ${file}`);
}
