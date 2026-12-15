/**
 * The overlay, as source text, served from a virtual specifier like the runtime.
 * Alt-click copies a handle, not an edit: the classes a visual edit writes fail `tokens:check`.
 */
export const OVERLAY_SOURCE = String.raw`
const HINT_ID = '__ui_inspector_hint';

/** The nearest ancestor carrying a source location, including the target. */
function locatedFrom(node) {
  let el = node;
  while (el && el !== document.body) {
    if (el.dataset && el.dataset.loc) return el;
    el = el.parentElement;
  }
  return null;
}

/** Tokens actually in play on the element, so the handle says what it looks like. */
function tokensOn(el) {
  const style = getComputedStyle(el);
  const interesting = ['--r-control', '--r-surface', '--r-window', '--density-row-height'];
  const out = {};
  for (const name of interesting) {
    const value = style.getPropertyValue(name).trim();
    if (value) out[name] = value;
  }
  return out;
}

function describe(el) {
  const loc = el.dataset.loc;
  const classes = (el.getAttribute('class') || '').trim();
  const lines = [
    loc,
    '<' + el.tagName.toLowerCase() + '>' + (el.id ? ' #' + el.id : ''),
  ];
  if (classes) lines.push('class="' + classes + '"');
  const testid = el.getAttribute('data-testid');
  if (testid) lines.push('data-testid="' + testid + '"');
  const tokens = tokensOn(el);
  const tokenText = Object.entries(tokens).map(([k, v]) => k + ': ' + v).join('  ');
  if (tokenText) lines.push(tokenText);
  return lines.join('\n');
}

function flash(text) {
  let hint = document.getElementById(HINT_ID);
  if (!hint) {
    hint = document.createElement('div');
    hint.id = HINT_ID;
    // Inline styles, not classes: the overlay must render identically whether or
    // not the page it is inspecting has a stylesheet, and it must never appear
    // in a Tailwind scan as a class this repo's token oracle would judge.
    hint.style.cssText = [
      'position:fixed', 'left:12px', 'bottom:12px', 'z-index:2147483647',
      'max-width:min(560px,calc(100vw - 24px))', 'padding:10px 12px',
      'font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace',
      'white-space:pre-wrap', 'color:#fff', 'background:rgba(17,17,17,.94)',
      'border-radius:8px', 'pointer-events:none',
      'box-shadow:0 8px 24px rgba(0,0,0,.35)',
    ].join(';');
    document.body.appendChild(hint);
  }
  hint.textContent = text;
  hint.style.opacity = '1';
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => { hint.style.opacity = '0'; }, 2600);
}

document.addEventListener(
  'click',
  (event) => {
    if (!event.altKey) return;
    const el = locatedFrom(event.target);
    if (!el) return;
    // Only once we know we have something: an alt-click on an unlocated element
    // must stay an ordinary click rather than being silently swallowed.
    event.preventDefault();
    event.stopPropagation();
    const text = describe(el);
    // clipboard.writeText needs a secure context; a dev server on plain http
    // over a forwarded port is not always one. Fall back rather than fail
    // silently — the point is to get the text to a human either way.
    const copied = navigator.clipboard
      ? navigator.clipboard.writeText(text).then(() => true, () => false)
      : Promise.resolve(false);
    copied.then((ok) => {
      flash(text + (ok ? '\n\n(copied)' : '\n\n(clipboard unavailable — select from the console)'));
      if (!ok) console.log('[ui-inspector]\n' + text);
    });
  },
  // Capture phase: an element with its own click handler (a Button, a menu item)
  // would otherwise consume the event before it reached us.
  true
);

console.info('[ui-inspector] alt-click any element to copy its source location.');
`;
