/** jest-dom, cleanup (timers too, so none fires after teardown) and the shared DOM mocks. */
import '@testing-library/jest-dom/vitest';
import { vi, afterEach, expect } from 'vitest';

// Normalizes Base UI's `useId()` output: the id counter shifts with test sharding.
const BASE_UI_ID_TEST = /base-ui-_r_[a-z0-9]+_/;
const BASE_UI_ID_ALL = /base-ui-_r_[a-z0-9]+_/g;
expect.addSnapshotSerializer({
  test: (val: unknown): boolean =>
    typeof Element !== 'undefined' && val instanceof Element && BASE_UI_ID_TEST.test(val.outerHTML),
  serialize(val: Element, config, indentation, depth, refs, printer) {
    // A clone no longer matches `test`, so the default DOM serializer handles it.
    const clone = val.cloneNode(true) as Element;
    for (const el of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
      for (const attr of el.getAttributeNames()) {
        const value = el.getAttribute(attr);
        if (value && BASE_UI_ID_TEST.test(value)) {
          el.setAttribute(attr, value.replace(BASE_UI_ID_ALL, 'base-ui-_r_X_'));
        }
      }
    }
    return printer(clone, config, indentation, depth, refs);
  },
});

// Pure-utility suites such as cn.test.ts run under node, where Testing Library cannot load.
const HAS_DOM = typeof window !== 'undefined';

if (HAS_DOM) {
  const { cleanup } = await import('@testing-library/react');
  const { installDomMocks } = await import('../src/test-setup');

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
  });

  installDomMocks();
}
