import { Kbd } from '@workers/react-ui';

/** The canonical use: a shortcut hint inside a sentence. */
export function Default() {
  return (
    <p className="text-sm text-neutral-12">
      Press <Kbd>⌘</Kbd> <Kbd>K</Kbd> to open the command palette.
    </p>
  );
}

/** The primary variant axis: light and dark chrome. */
export function Variants() {
  return (
    <div className="flex items-center gap-6">
      <div className="inline-flex items-center gap-1">
        <Kbd variant="light">⌘</Kbd>
        <Kbd variant="light">S</Kbd>
        <span className="ml-2 text-xs text-neutral-11">light</span>
      </div>
      <div className="inline-flex items-center gap-1">
        <Kbd variant="dark">⌘</Kbd>
        <Kbd variant="dark">S</Kbd>
        <span className="ml-2 text-xs text-neutral-11">dark</span>
      </div>
    </div>
  );
}

/** Sizes. */
export function Sizes() {
  return (
    <div className="flex items-center gap-6">
      <div className="inline-flex items-center gap-1">
        <Kbd size="sm">Esc</Kbd>
        <span className="ml-2 text-xs text-neutral-11">sm</span>
      </div>
      <div className="inline-flex items-center gap-1">
        <Kbd size="md">Esc</Kbd>
        <span className="ml-2 text-xs text-neutral-11">md</span>
      </div>
    </div>
  );
}

/** A realistic shortcut list. */
export function ShortcutList() {
  return (
    <div className="flex max-w-xs flex-col gap-2">
      {[
        { keys: ['⌘', 'K'], label: 'Command palette' },
        { keys: ['⌘', 'S'], label: 'Save page' },
        { keys: ['⌘', '⇧', 'P'], label: 'Publish' },
        { keys: ['Esc'], label: 'Close dialog' },
      ].map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-4">
          <span className="text-sm text-neutral-12">{row.label}</span>
          <span className="inline-flex items-center gap-1">
            {row.keys.map((k) => (
              <Kbd key={k}>{k}</Kbd>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}
