/**
 * The JSX dev-runtime shim, as source text. React 19's `jsxDEV` drops the source argument,
 * so the shim reads it at the call boundary and stamps `data-loc` on host elements only.
 */
export const JSX_DEV_RUNTIME_SOURCE = `
import { Fragment, jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime';

export { Fragment };

export function jsxDEV(type, config, maybeKey, isStaticChildren, source, self) {
  // Host elements only — 'div', 'span', 'button'. A component (function or
  // object type) owns its own prop contract.
  if (typeof type === 'string' && source && config && !config['data-loc']) {
    // A new object, never a mutation: React freezes props in development, and
    // the same config object can be shared across re-renders.
    config = {
      ...config,
      'data-loc': source.fileName + ':' + source.lineNumber + ':' + source.columnNumber,
    };
  }
  // Arguments 5 and 6 are still forwarded. React 19 ignores them, but a future
  // version that reads them again should see exactly what oxc produced.
  return reactJsxDEV(type, config, maybeKey, isStaticChildren, source, self);
}

// oxc emits jsxDEV for every element in development, including static ones, so
// these two are aliases rather than separate paths.
export const jsx = jsxDEV;
export const jsxs = jsxDEV;
`;

/** The bare import root oxc emits for a spread-plus-key element; it must export `createElement`. */
export const CREATE_ELEMENT_SOURCE = `
export { createElement, cloneElement, isValidElement, Fragment } from 'react';
`;
