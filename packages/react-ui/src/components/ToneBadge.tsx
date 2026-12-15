/**
 * A status word in one of five tones. Colour is spent on exceptions: `ok` is a quiet neutral chip.
 * Shape carries what colour cannot: `warn` and `bad` take a dot, `unknown` an outline.
 */

import type { ReactNode } from 'react';
import { Badge } from './Badge';

export type StatusTone = 'ok' | 'warn' | 'bad' | 'active' | 'unknown';

export interface ToneBadgeProps {
  tone: StatusTone;
  children: ReactNode;
  size?: 'sm' | 'md';
}

const TONE_PRESENTATION: Record<
  StatusTone,
  { color: 'neutral' | 'warning' | 'error' | 'info'; variant: 'solid' | 'dot' | 'outline' }
> = {
  ok: { color: 'neutral', variant: 'solid' },
  warn: { color: 'warning', variant: 'dot' },
  bad: { color: 'error', variant: 'dot' },
  // Underway: neither fine nor failing yet.
  active: { color: 'info', variant: 'dot' },
  unknown: { color: 'neutral', variant: 'outline' },
};

export function ToneBadge({ tone, children, size }: ToneBadgeProps) {
  const { color, variant } = TONE_PRESENTATION[tone];
  return (
    <Badge color={color} variant={variant} size={size}>
      {children}
    </Badge>
  );
}
