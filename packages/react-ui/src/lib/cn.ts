import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Scales `@theme` publishes that tailwind-merge lacks; without them `ring-primary-8` drops a width.
const SCALE_NAMES = [
  'primary',
  'destructive',
  'warning',
  'info',
  'neutral',
  'yellow',
  'secondary',
  'muted',
  'accent',
  'sidebar',
  'sidebar-primary',
  'sidebar-accent',
] as const;

// Single tokens; without them `bg-surface-page` and `bg-neutral-2` would both survive a merge.
const SINGLE_TOKEN_ROLES = [
  'surface-page',
  'surface-chrome',
  'surface-control',
  'border-structural',
  'border-interactive',
] as const;

// tailwind-merge does not know these belong to `rounded`. A test keeps them in step with
// `styles/tokens.css`, since this browser code cannot read the stylesheet.
const RADIUS_TIERS = ['control', 'surface', 'window'] as const;

const SCALE_STEPS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as const;
const SCALE_TEXT_VARIANTS = ['foreground', 'contrast'] as const;

function buildCustomColorValues(): string[] {
  const out: string[] = [];
  for (const scale of SCALE_NAMES) {
    for (const step of SCALE_STEPS) {
      out.push(`${scale}-${step}`);
    }
    for (const v of SCALE_TEXT_VARIANTS) {
      out.push(`${scale}-${v}`);
    }
    out.push(scale);
  }
  out.push(...SINGLE_TOKEN_ROLES);
  return out;
}

const CUSTOM_COLORS = buildCustomColorValues();

// Each group is registered because a measured override did not merge without it.
const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'bg-color': [{ bg: CUSTOM_COLORS }],
      'text-color': [{ text: CUSTOM_COLORS }],
      'border-color': [{ border: CUSTOM_COLORS }],
      'divide-color': [{ divide: CUSTOM_COLORS }],
      'ring-color': [{ ring: CUSTOM_COLORS }],
      'ring-offset-color': [{ 'ring-offset': CUSTOM_COLORS }],
      rounded: [{ rounded: RADIUS_TIERS }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return customTwMerge(clsx(inputs));
}
