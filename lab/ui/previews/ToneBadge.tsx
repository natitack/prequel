import { ToneBadge } from '@workers/react-ui';

// Colour is spent only on the exceptions: `warn` and `bad` take a dot, `unknown` an outline.

/** Every tone, in the order a status table sorts them. */
export function Tones() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ToneBadge tone="bad">offline</ToneBadge>
      <ToneBadge tone="warn">degraded</ToneBadge>
      <ToneBadge tone="active">running</ToneBadge>
      <ToneBadge tone="unknown">not read</ToneBadge>
      <ToneBadge tone="ok">healthy</ToneBadge>
    </div>
  );
}

/** In a list, healthy rows recede and the one that needs you does not. */
export function InAList() {
  const rows = [
    { name: 'Notes', tone: 'ok' as const, word: 'healthy' },
    { name: 'Gateway', tone: 'ok' as const, word: 'healthy' },
    { name: 'Sync', tone: 'warn' as const, word: 'degraded' },
    { name: 'Search', tone: 'ok' as const, word: 'healthy' },
  ];
  return (
    <ul className="max-w-xs space-y-2 text-sm">
      {rows.map((row) => (
        <li key={row.name} className="flex items-center justify-between">
          <span className="text-neutral-12">{row.name}</span>
          <ToneBadge tone={row.tone}>{row.word}</ToneBadge>
        </li>
      ))}
    </ul>
  );
}
