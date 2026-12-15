/**
 * Forces `:hover`, `:focus-visible` or `:disabled` for a whole document: each matching rule is
 * cloned under a `[data-force-state]` ancestor. A page cannot send CDP, so it rewrites the sheets.
 */

export const FORCEABLE_STATES = ['hover', 'focus-visible', 'disabled'] as const;

export type ForceableState = (typeof FORCEABLE_STATES)[number];

export function isForceableState(value: string | null): value is ForceableState {
  return value !== null && (FORCEABLE_STATES as readonly string[]).includes(value);
}

/** Marks the root so the rewritten selectors match. */
export const FORCE_ATTR = 'data-force-state';

const STYLE_ID = 'lab-forced-state';

function rewriteSelector(selector: string, state: ForceableState): string | null {
  const pseudo = new RegExp(String.raw`(?<!\\):${state}\b`, 'g');
  if (!pseudo.test(selector)) return null;

  return selector
    .split(',')
    .map((part) => {
      const trimmed = part.trim();
      if (!new RegExp(String.raw`(?<!\\):${state}\b`).test(trimmed)) return null;
      const withoutPseudo = trimmed.replace(pseudo, '');
      return `[${FORCE_ATTR}~='${state}'] ${withoutPseudo}`;
    })
    .filter((x): x is string => x !== null)
    .join(', ');
}

function collect(rules: CSSRuleList, state: ForceableState, out: string[]): void {
  for (const rule of Array.from(rules)) {
    // `'cssRules' in rule` is true for every rule under CSS Nesting; test `children.length`.
    const children = (rule as Partial<CSSGroupingRule>).cssRules;

    if (rule instanceof CSSStyleRule) {
      const selector = rewriteSelector(rule.selectorText, state);
      if (selector && rule.style.cssText) out.push(`${selector} { ${rule.style.cssText} }`);
      if (children && children.length > 0) collect(children, state, out);
      continue;
    }

    if (!children || children.length === 0) continue;

    const inner: string[] = [];
    collect(children, state, inner);
    if (inner.length === 0) continue;

    if (rule instanceof CSSMediaRule) {
      // Survives `@media (hover: hover)`: the forced state shows on a device that never matches it.
      const text = rule.media.mediaText;
      out.push(
        text.includes('hover') ? inner.join('\n') : `@media ${text} { ${inner.join('\n')} }`
      );
      continue;
    }
    if (rule instanceof CSSSupportsRule) {
      out.push(`@supports ${rule.conditionText} { ${inner.join('\n')} }`);
      continue;
    }
    out.push(inner.join('\n'));
  }
}

/** Installs the forced-state stylesheet and marks the root; 0 means the state is unstyled here. */
export function forceState(state: ForceableState, doc: Document = document): number {
  doc.getElementById(STYLE_ID)?.remove();

  const out: string[] = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // A cross-origin sheet is unreadable by design.
    }
    collect(rules, state, out);
  }

  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = out.join('\n');
  doc.head.append(style);
  doc.documentElement.setAttribute(FORCE_ATTR, state);
  return out.length;
}
