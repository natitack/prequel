import type { ThemeState } from '@workers/react-ui/theme';

import { isForceableState, type ForceableState } from './force-state';

/**
 * The lab's view state lives in the query string: `shots.mjs` is a plain list of URLs, and a view
 * is a link, e.g. `?c=Button&story=Variants&mode=dark&hue=140&radius=0`.
 */

export interface LabView {
  component: string | null;
  story: string | null;
  /** Bare mode: no cards or captions. The lab stage passes `bare=0` to keep them. */
  bare: boolean;
  /** A second story beside `story`, for a pair that a single-layout screen cannot show. */
  compare: string | null;
  /** One forced interaction state for this document: `preview.html` reads it. */
  forceState: ForceableState | null;
  /** Shell-side: render one pane per forceable state. */
  states: boolean;
  theme: Partial<ThemeState>;
}

const num = (params: URLSearchParams, key: string): number | undefined => {
  const raw = params.get(key);
  if (raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
};

const oneOf = <T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[]
): T | undefined => {
  const raw = params.get(key);
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : undefined;
};

export function readView(search = window.location.search): LabView {
  const p = new URLSearchParams(search);
  // Only keys that are present become overrides: an absent key keeps the stored value.
  const theme: Partial<ThemeState> = {};
  const mode = oneOf(p, 'mode', ['light', 'dark', 'system'] as const);
  if (mode) theme.mode = mode;
  const fontSans = oneOf(p, 'font', [
    'plex',
    'system',
    'inter',
    'geist',
    'jetbrains-mono',
  ] as const);
  if (fontSans) theme.fontSans = fontSans;

  const hue = num(p, 'hue');
  if (hue !== undefined) theme.primaryHue = hue;
  const lightness = num(p, 'lightness');
  if (lightness !== undefined) theme.lightness = lightness;
  const chroma = num(p, 'chroma');
  if (chroma !== undefined) theme.chroma = chroma;
  const radius = num(p, 'radius');
  if (radius !== undefined) theme.radius = radius;

  return {
    component: p.get('c'),
    story: p.get('story'),
    bare: p.get('bare') !== '0',
    compare: p.get('compare'),
    forceState: isForceableState(p.get('state')) ? (p.get('state') as ForceableState) : null,
    states: p.get('states') === '1',
    theme,
  };
}

/** Replaces the URL: the lab is a workbench, so it keeps no history. */
export function writeView(next: {
  component?: string | null;
  story?: string | null;
  compare?: string | null;
  states?: boolean;
}): void {
  const p = new URLSearchParams(window.location.search);
  if ('component' in next) {
    if (next.component) p.set('c', next.component);
    else p.delete('c');
    // A story belongs to its component, and a comparison cannot outlive the switch.
    p.delete('story');
    p.delete('compare');
    p.delete('states');
  }
  if ('story' in next) {
    if (next.story) p.set('story', next.story);
    else p.delete('story');
    if (!next.story) p.delete('compare');
  }
  if ('compare' in next) {
    if (next.compare) p.set('compare', next.compare);
    else p.delete('compare');
  }
  if ('states' in next) {
    if (next.states) p.set('states', '1');
    else p.delete('states');
  }
  const qs = p.toString();
  window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
}
