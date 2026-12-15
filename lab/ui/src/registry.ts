import type { ComponentType } from 'react';

/** The lab's index of everything it can render, read in place from `previews/` and `screens/`. */

export interface PreviewMeta {
  // `single` is for subjects that own the page: their overlays and themes would collide otherwise.
  layout?: 'grid' | 'column' | 'single';
  /** Story shown first, and the one `shots.mjs` captures. Defaults to `Default`. */
  primaryStory?: string;
  minHeight?: number;
  /** Audit checks this subject must skip, each mapped to the reason it is on the list. */
  audit?: Partial<Record<'tap' | 'landmark' | 'overflow' | 'ceiling' | 'console', string>>;
}

export interface Story {
  name: string;
  Component: ComponentType;
  /** The JSDoc above the export, as authored. Filled in by the source sidecar. */
  doc?: string;
}

export interface PreviewModule {
  meta?: PreviewMeta;
  [exportName: string]: unknown;
}

/** Lazy: an eager glob would load every preview into each `shots.mjs` page load. */
const previewModules = import.meta.glob<PreviewModule>('../previews/*.tsx');

const screenModules = import.meta.glob<PreviewModule>('../screens/*.tsx');

const modules: Record<string, () => Promise<PreviewModule>> = {
  ...previewModules,
  ...screenModules,
};

/** `?raw` is the only way to recover the authored JSDoc, which does not survive compilation. */
const sources: Record<string, string> = {
  ...import.meta.glob<string>('../previews/*.tsx', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob<string>('../screens/*.tsx', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
};

const nameOf = (path: string): string => path.replace(/^.*\//, '').replace(/\.tsx$/, '');

const namesIn = (group: Record<string, unknown>): string[] =>
  Object.keys(group)
    .map(nameOf)
    .filter((n) => !n.startsWith('_'))
    .sort((a, b) => a.localeCompare(b));

export const COMPONENT_NAMES: readonly string[] = namesIn(previewModules);

export const SCREEN_NAMES: readonly string[] = namesIn(screenModules);

const pathFor = (component: string): string | undefined =>
  Object.keys(modules).find((p) => nameOf(p) === component);

/** Pull `/** … *\/` immediately preceding `export function <name>` out of the source. */
function docsFromSource(src: string): Map<string, string> {
  const docs = new Map<string, string>();
  const re = /\/\*\*([\s\S]*?)\*\/\s*export function ([A-Za-z0-9_]+)/g;
  for (const m of src.matchAll(re)) {
    const body = m[1]
      .split('\n')
      .map((line) => line.replace(/^\s*\*?\s?/, '').trimEnd())
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (body) docs.set(m[2], body);
  }
  return docs;
}

export interface LoadedPreview {
  component: string;
  meta: PreviewMeta;
  stories: Story[];
}

export async function loadPreview(component: string): Promise<LoadedPreview | null> {
  const path = pathFor(component);
  if (!path) return null;

  const mod = await modules[path]();
  const docs = docsFromSource(sources[path] ?? '');
  const meta = (mod.meta ?? {}) as PreviewMeta;
  const primary = meta.primaryStory ?? 'Default';

  const stories: Story[] = Object.entries(mod)
    .filter(
      (entry): entry is [string, ComponentType] =>
        entry[0] !== 'meta' && /^[A-Z]/.test(entry[0]) && typeof entry[1] === 'function'
    )
    .map(([name, Component]) => ({ name, Component, doc: docs.get(name) }))
    // Keys are sorted by the spec, so the canonical story is pinned to the front here.
    .sort((a, b) =>
      a.name === primary ? -1 : b.name === primary ? 1 : a.name.localeCompare(b.name)
    );

  return { component, meta, stories };
}
