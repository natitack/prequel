import { describe, expect, it } from 'vitest';
import { transformWithOxc } from 'vite';
import { uiInspector, UI_INSPECTOR_IDS } from '../src/index';

/**
 * The tripwire: oxc's dev transform passes the source location as argument 5 of `jsxDEV`.
 * React 19 drops that argument, so a change in oxc would silently stop `data-loc`.
 */
const SOURCE = `export function Demo() {
  return (
    <div className="a">
      <span>hi</span>
    </div>
  );
}
`;

describe('oxc dev-transform contract', () => {
  it('passes the source location as argument 5 of jsxDEV', async () => {
    const out = await transformWithOxc(SOURCE, '/abs/src/Demo.tsx', {
      jsx: { runtime: 'automatic', development: true },
    });

    expect(out.code).toContain('jsxDEV');
    expect(out.code).toMatch(/fileName:\s*_jsxFileName/);
    expect(out.code).toMatch(/lineNumber:\s*3/);
    expect(out.code).toMatch(/columnNumber:\s*5/);
    expect(out.code).toMatch(/_jsxDEV\(\s*"div",[\s\S]*?\}, void 0, false, \{/);
  });

  it('redirects the runtime import when importSource is set', async () => {
    const out = await transformWithOxc(SOURCE, '/abs/src/Demo.tsx', {
      jsx: {
        runtime: 'automatic',
        development: true,
        importSource: UI_INSPECTOR_IDS.source,
      },
    });

    // oxc appends `/jsx-dev-runtime`; the plugin's resolveId must answer this exact specifier.
    expect(out.code).toContain(`from "${UI_INSPECTOR_IDS.runtime}"`);
  });

  it('still emits the production runtime when development is off', async () => {
    const out = await transformWithOxc(SOURCE, '/abs/src/Demo.tsx', {
      jsx: { runtime: 'automatic', development: false },
    });

    expect(out.code).toContain('react/jsx-runtime');
    expect(out.code).not.toContain('jsxDEV');
    expect(out.code).not.toContain('fileName');
  });
});

describe('the plugin resolves exactly what oxc asks for', () => {
  it('answers the runtime and overlay ids and nothing else', () => {
    const plugin = uiInspector();
    const resolve = plugin.resolveId as (id: string) => string | undefined;
    const load = plugin.load as (id: string) => string | undefined;

    const runtimeId = resolve(UI_INSPECTOR_IDS.runtime);
    expect(runtimeId).toBe(UI_INSPECTOR_IDS.resolvedPrefix + UI_INSPECTOR_IDS.runtime);
    expect(load(runtimeId as string)).toContain('data-loc');

    const overlayId = resolve(UI_INSPECTOR_IDS.overlay);
    expect(load(overlayId as string)).toContain('altKey');

    expect(resolve('react')).toBeUndefined();
    expect(load('react')).toBeUndefined();
  });

  it('emits a bare import of the import source root for spread+key elements, and answers it', async () => {
    // Spread+key elements go through createElement, imported from the bare source root.
    const out = await transformWithOxc(
      'const d = { to: "/x" };\nexport function Demo() {\n  return <a href={d.to} {...d} key={d.to}>x</a>;\n}\n',
      '/abs/src/Demo.tsx',
      { jsx: { runtime: 'automatic', development: true, importSource: UI_INSPECTOR_IDS.source } }
    );
    expect(out.code).toContain(`from "${UI_INSPECTOR_IDS.source}"`);

    const plugin = uiInspector();
    const resolve = plugin.resolveId as (id: string) => string | undefined;
    const load = plugin.load as (id: string) => string | undefined;
    const bareId = resolve(UI_INSPECTOR_IDS.source);
    expect(bareId).toBe(UI_INSPECTOR_IDS.resolvedPrefix + UI_INSPECTOR_IDS.source);
    expect(load(bareId as string)).toContain('createElement');
  });

  it('stamps host elements only', () => {
    const load = uiInspector().load as (id: string) => string;
    const runtime = load(UI_INSPECTOR_IDS.resolvedPrefix + UI_INSPECTOR_IDS.runtime);
    // A composite element's props are its own API, so only host elements are stamped.
    expect(runtime).toContain("typeof type === 'string'");
  });
});
