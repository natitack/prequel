/**
 * Insert a block into a wrangler.toml, keeping every other line and comment intact.
 * A line splice, since a parse and serialize round trip drops the comments.
 */

import type { D1Env } from './d1.js';

/** Either the rewritten text, or why it could not be produced. */
export type InsertResult =
  { text: string; error?: undefined } | { text?: undefined; error: string };

export function headerPath(line: string): string | null {
  const match = /^\s*\[\[?([^\]]+)\]\]?\s*$/.exec(line);
  return match ? match[1].trim() : null;
}

/** The section path of an env's `[[d1_databases]]` entries. */
export function d1SectionPath(env: D1Env): string {
  return env === 'local' ? 'd1_databases' : `env.${env}.d1_databases`;
}

/** Whether a `[[<section>]]` block with this `binding` exists. Every insert checks first. */
export function findBinding(
  text: string,
  section: string,
  binding: string
): { line: number } | null {
  const lines = text.split('\n');
  let inSection = false;
  for (let i = 0; i < lines.length; i++) {
    const path = headerPath(lines[i]);
    if (path !== null) {
      inSection = path === section;
      continue;
    }
    if (!inSection) continue;
    const match = /^\s*binding\s*=\s*"([^"]*)"/.exec(lines[i]);
    if (match && match[1] === binding) return { line: i };
  }
  return null;
}

/**
 * Insert `block` after the last `[[<section>]]` entry. Anchoring there keeps the insert out of
 * another env's block. Returns `{ error }` when there is no entry to anchor after.
 */
export function insertAfterLastEntry(text: string, section: string, block: string): InsertResult {
  const lines = text.split('\n');
  let lastEntryStart = -1;
  let lastEntryEnd = -1;
  let inSection = false;

  for (let i = 0; i < lines.length; i++) {
    const path = headerPath(lines[i]);
    if (path !== null) {
      if (inSection) lastEntryEnd = i;
      if (path === section) {
        inSection = true;
        lastEntryStart = i;
        lastEntryEnd = -1;
      } else {
        inSection = false;
      }
      continue;
    }
  }

  if (lastEntryStart === -1) {
    return { error: `no existing [[${section}]] block to anchor after` };
  }

  // End of the last entry: the next header, or the last non-blank line after it.
  let end = lastEntryEnd === -1 ? lines.length : lastEntryEnd;
  while (end > lastEntryStart && lines[end - 1].trim() === '') end--;

  const next = [...lines.slice(0, end), '', ...block.split('\n'), ...lines.slice(end)];
  return { text: next.join('\n') };
}

/** Insert a `key?: type;` member after the last member matching `afterPattern`. */
export function insertInterfaceMember(
  text: string,
  interfaceName: string,
  member: string,
  afterPattern: RegExp
): InsertResult {
  const open = new RegExp(`interface\\s+${interfaceName}\\b[^{]*\\{`).exec(text);
  if (!open) return { error: `interface ${interfaceName} not found` };

  const lines = text.split('\n');
  const startLine = text.slice(0, open.index).split('\n').length - 1;

  let depth = 0;
  let closeLine = -1;
  let anchor = -1;
  for (let i = startLine; i < lines.length; i++) {
    if (i > startLine && afterPattern.test(lines[i])) anchor = i;
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          closeLine = i;
          break;
        }
      }
    }
    if (closeLine !== -1) break;
  }
  if (closeLine === -1) return { error: `could not find the end of interface ${interfaceName}` };

  const at = anchor === -1 ? closeLine : anchor + 1;
  const next = [...lines.slice(0, at), ...member.split('\n'), ...lines.slice(at)];
  return { text: next.join('\n') };
}
