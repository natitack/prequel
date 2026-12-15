# Screenshot capture in this devcontainer

**A local `chromium.launch()` in this devcontainer never produces a composited
frame.** `page.pdf()` (`Page.printToPDF`, no compositor involved) and plain
navigation/`evaluate` succeed instantly; `page.screenshot()` — and a raw CDP
`Page.captureScreenshot` sent over a `newCDPSession`, which rules out a
Playwright bug — hang forever. Every launch-arg variant changes nothing
(`--no-sandbox`, `--disable-gpu`, `--disable-dev-shm-usage`, `--headless=old`,
`--single-process`, `--use-gl=swiftshader`, `--use-angle=swiftshader`,
`--in-process-gpu`, `--run-all-compositor-stages-before-draw`). While hung the
browser, renderer and GPU processes all stay alive, blocked in ordinary
`futex`/`poll` waits — nothing ever signals a completed frame, and it does not
fail loudly. The same symptom breaks Playwright's `.click()` actionability check,
which also waits on a painted frame.

The identical call **succeeds in under a second** inside a plain `docker run`
container — including with `--cap-drop=ALL --user 1000:1000`, matching this
devcontainer's own unprivileged posture, which rules out privilege level as the
explanation. The boundary is sharp and reproducible in both directions: it breaks
in this devcontainer's process tree and works in any container.

**The fix**: run Chromium in that container and connect to it over CDP instead
of launching it locally.

```bash
scripts/dev/screenshot-chrome.sh start                                    # once per session
PLAYWRIGHT_CDP_ENDPOINT=http://localhost:9222 pnpm --filter @lab/ui run shots
```

Every capture harness opens its browser through `openBrowser()` from
`@workers/spa-e2e`, which connects via `chromium.connectOverCDP()` when
`PLAYWRIGHT_CDP_ENDPOINT` is set and calls `chromium.launch()` otherwise, so CI
and anywhere direct launch works are untouched.

`--network host` is load-bearing, not incidental: Chromium refuses to bind
DevTools to a non-loopback address regardless of `--remote-debugging-address` (a
deliberate upstream restriction), so a bridge-networked container's debug port is
unreachable from outside it; host networking makes the container's loopback this
devcontainer's own loopback. `browser.close()` on a CDP-connected browser
disconnects rather than kills the remote Chrome, so the container is a
long-lived, reusable dev-server-like process — start it once, run `shots` as many
times as you like, `scripts/dev/screenshot-chrome.sh stop` when done.

Assert on the DOM and computed styles too; it remains stronger evidence for
anything mechanical. The theme engine is checkable directly:

```js
getComputedStyle(document.documentElement).getPropertyValue('--primary-9');
// '#2c9600' at the shipped default (hue 140, L 59, C 19). A grey value here
// means applyTheme() never ran and you are looking at tokens.css's fallbacks.
```

## Three ways this still looks broken when it is not

1. **A cold Vite dev server blows the harness's 30s `page.goto` budget.** One
   warm-up navigation fixes it; after that the same URL loads in ~1s and every
   capture succeeds. Vite has to optimize deps and transform the whole module
   graph on the first request, and this box is usually contended. **A `page.goto`
   timeout here is not evidence of a networking problem.**
2. **A page that never rendered can still log `✓`.** A `settle()` that swallows
   its selector waits (`.catch(() => {})`, as the notes app's does so a missing nav
   does not abort a run) writes a blank white PNG. `createShotReport`, which the
   apps and the lab all pass, then fails the run on it as
   blank. **Still look at the PNG.**
3. **Pointing `--base` at this container's routable IP produces exactly that
   blank PNG.** It is the obvious move when you suspect the container cannot
   reach `localhost`, and it is wrong twice over. The container runs with
   `--network host` against a dockerd inside this devcontainer, so it already
   shares this namespace. And the SPA dev servers send
   `upgrade-insecure-requests` plus HSTS: Chromium exempts `localhost` as a
   trustworthy origin but not an IP, so on `http://172.17.0.3:5175` every module
   request is upgraded to `https://`, Vite speaks no TLS, and the console fills
   with `ERR_SSL_PROTOCOL_ERROR` while `page.title()` still returns the right
   title from the one document that did load. **Keep `localhost`.**
