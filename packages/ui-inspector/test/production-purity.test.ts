import { describe, expect, it } from 'vitest';
import { uiInspector } from '../src/index';

/**
 * The inspector cannot reach a build: `data-loc` carries absolute filesystem paths.
 */
describe('the inspector cannot reach a production build', () => {
  it('is serve-only', () => {
    // Vite skips a plugin unless `apply` is the literal 'serve'.
    expect(uiInspector().apply).toBe('serve');
  });

  it('sets jsxImportSource only when enabled, and never anything else', () => {
    const plugin = uiInspector();
    const config = plugin.config as () => { oxc?: { jsx?: { importSource?: string } } } | undefined;

    const applied = config();
    expect(applied?.oxc?.jsx?.importSource).toBe('virtual:ui-inspector');
    // The config hook contributes only `oxc`, since it merges into every product's config.
    expect(Object.keys(applied ?? {})).toEqual(['oxc']);
  });

  it('contributes nothing at all when disabled', () => {
    const plugin = uiInspector({ enabled: false });
    const config = plugin.config as () => unknown;
    const resolve = plugin.resolveId as (id: string) => string | undefined;
    const load = plugin.load as (id: string) => string | undefined;
    const html = plugin.transformIndexHtml as () => unknown;

    expect(config()).toBeUndefined();
    expect(resolve('virtual:ui-inspector/jsx-dev-runtime')).toBeUndefined();
    expect(load('\0virtual:ui-inspector/jsx-dev-runtime')).toBeUndefined();
    expect(html()).toBeUndefined();
  });

  it('injects the overlay into the body, as a module, URL-safely', () => {
    const html = uiInspector().transformIndexHtml as () => {
      tag: string;
      attrs: Record<string, string>;
      injectTo: string;
    }[];
    const [tag] = html();
    expect(tag.tag).toBe('script');
    expect(tag.attrs.type).toBe('module');
    expect(tag.injectTo).toBe('body');

    // A raw `\0` cannot survive a URL, so the dev server never answered; Vite uses `__x00__`.
    expect(tag.attrs.src).toBe('/@id/__x00__virtual:ui-inspector/overlay');
    expect(tag.attrs.src).not.toContain('\0');
  });
});
