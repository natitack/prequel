import type { Plugin } from 'vite';
// Node loads this config and needs real filenames, so `.ts` extensions stay explicit.
// `allowImportingTsExtensions` in this package's tsconfig lets the compiler agree.
import { JSX_DEV_RUNTIME_SOURCE, CREATE_ELEMENT_SOURCE } from './runtime.ts';
import { OVERLAY_SOURCE } from './overlay.ts';

/**
 * Dev-only element-to-source inspector: alt-click an element to copy its `file:line:col`.
 * Serve-only: `data-loc` on shipped markup would leak filesystem paths.
 */

const VIRTUAL_SOURCE = 'virtual:ui-inspector';
const RUNTIME_ID = `${VIRTUAL_SOURCE}/jsx-dev-runtime`;
const OVERLAY_ID = `${VIRTUAL_SOURCE}/overlay`;
const RESOLVED_PREFIX = '\0';

export interface UiInspectorOptions {
  enabled?: boolean;
}

export function uiInspector(options: UiInspectorOptions = {}): Plugin {
  const enabled = options.enabled ?? true;

  return {
    name: 'ui-inspector',
    apply: 'serve',
    enforce: 'pre',

    config() {
      if (!enabled) return undefined;
      return {
        oxc: { jsx: { importSource: VIRTUAL_SOURCE } },
      };
    },

    resolveId(id) {
      if (!enabled) return undefined;
      if (id === RUNTIME_ID || id === OVERLAY_ID || id === VIRTUAL_SOURCE)
        return RESOLVED_PREFIX + id;
      return undefined;
    },

    load(id) {
      if (!enabled) return undefined;
      if (id === RESOLVED_PREFIX + RUNTIME_ID) return JSX_DEV_RUNTIME_SOURCE;
      if (id === RESOLVED_PREFIX + OVERLAY_ID) return OVERLAY_SOURCE;
      if (id === RESOLVED_PREFIX + VIRTUAL_SOURCE) return CREATE_ELEMENT_SOURCE;
      return undefined;
    },

    transformIndexHtml() {
      if (!enabled) return undefined;
      return [
        {
          tag: 'script',
          // `__x00__`, not a literal NUL: a raw NUL cannot survive the URL that serves the module.
          attrs: { type: 'module', src: `/@id/__x00__${OVERLAY_ID}` },
          injectTo: 'body',
        },
      ];
    },
  };
}

/** Exported for the contract test, so the ids cannot drift from the assertions. */
export const UI_INSPECTOR_IDS = {
  source: VIRTUAL_SOURCE,
  runtime: RUNTIME_ID,
  overlay: OVERLAY_ID,
  resolvedPrefix: RESOLVED_PREFIX,
} as const;
