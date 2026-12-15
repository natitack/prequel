# @workers/ui-inspector

Dev-only element-to-source inspector. **Alt-click any element** in a running app
and its source location, tag, classes and resolved design tokens land on the
clipboard, ready to paste to a coding agent.

```
/workspaces/prequel/lab/ui/previews/Button.tsx:16:5
<div>
class="flex flex-wrap items-center gap-3"
--r-control: calc(0.5rem * 0.375)  --density-row-height: 40px
```

It is already wired into the design lab and, through
[@workers/client-config](../client-config/), into every SPA dev server.
Nothing to enable.

## How it works, and why it is ~100 lines

This is the one idea worth taking from Onlook — a stable DOM→source handle — and
none of its code. Onlook stamps identifiers with a Babel AST pass over a project
loaded into a remote container. Here the compiler has already done the work:

oxc's dev JSX transform emits:

```js
_jsxDEV('span', props, key, isStatic, { fileName, lineNumber, columnNumber }, this);
```

React 19's `jsxDEV` takes four parameters, so arguments 5 and 6 are computed, passed, and dropped.
React 18 read argument 5 into `fiber._debugSource`; React 19 has no `_debugSource`, which is why
off-the-shelf click-to-component tools do not work on this stack, and why this reads the argument
at the call boundary instead of a fiber field.

So the plugin points `jsxImportSource` at a shim that reads argument 5, stamps
`data-loc` on host elements, and delegates to React's real runtime. No AST pass,
no `@rolldown/plugin-babel` (which `@vitejs/plugin-react` v6 would otherwise need
since it dropped Babel for oxc), no second traversal of every file.

Both the shim and the overlay are served from **virtual** specifiers. oxc injects
the runtime import into every file it transforms — including all of
`packages/react-ui/src` when an app compiles it from source — so a bare package
specifier would force this package into react-ui's dependencies, which the
dependency-closed rule in its README forbids.

## What it does not do

**It does not write back to source.** Onlook's fourth pillar is an AI-assisted
edit; the editor here is a coding agent with the whole repository in context and the
repository's oracles behind it. A GUI that can set one Tailwind class competes with
that and loses, and the classes a visual nudger produces (`rounded-lg`,
`rounded-[7px]`, `bg-neutral-3`) are exactly the ones `pnpm run tokens:check`
rejects, so it would be a machine for generating unpushable diffs. The output is
a handle, not an edit.

## Invariants and gotchas

**Third-party DOM carries no location.** Vite pre-bundles `node_modules` rather
than running them through our JSX transform, so a `<button>` rendered inside Base
UI has no `data-loc` — which is most of react-ui's overlays and form controls.
The overlay walks up to the nearest first-party ancestor instead, so an alt-click
on a `Button` reports the line in the file that _used_ it. That is usually the
more useful answer anyway.

**It can never reach a build.** `apply: 'serve'` — `data-loc` holds an absolute
filesystem path, and shipping it would put the build machine's directory layout
in every user's DOM. `test/production-purity.test.ts` asserts the mechanism: the plugin is
serve-only, and contributes nothing at all when disabled.

## Tests

`pnpm --filter @workers/ui-inspector test` runs both files.

`test/oxc-contract.test.ts` is a **tripwire**, not a unit test. Nothing has
promised us that argument-5 shape: it is not in oxc's public API, not in Vite's,
and React ignores it. If it changes, `data-loc` stops appearing silently and the
inspector looks switched off. If it fails after a dependency bump, read the new output and update
`runtime.ts` — do not delete the test.
