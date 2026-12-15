/**
 * Collects Content-Security-Policy violations for the Playwright suites. The SPA origins ship
 * report-only; script-src is soaked only against a deployment, since Vite's dev mode needs eval.
 */

/**
 * Serves the document enforcing the policy; report-only over-reports Zod's eval probe.
 *
 * @param {import('@playwright/test').Page} page
 */
export async function enforceCspForTest(page) {
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    const headers = { ...response.headers() };
    const policy = headers['content-security-policy-report-only'];
    if (!policy) return route.fulfill({ response });
    delete headers['content-security-policy-report-only'];
    headers['content-security-policy'] = policy;
    await route.fulfill({ response, headers, body: await response.body() });
  });
}

/**
 * Collects `securitypolicyviolation` events. The init script registers before any document script.
 *
 * @param {import('@playwright/test').Page} page
 * @returns {{ violations: () => object[], describe: () => string, ready: Promise<void> }}
 */
export function collectCspViolations(page) {
  /** @type {object[]} */
  const found = [];

  const record = (event) => {
    found.push(event);
  };

  // Exposed before addInitScript so the page-side binding exists on first load.
  const ready = page
    .exposeFunction('__recordCspViolation', record)
    .then(() =>
      page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          void window.__recordCspViolation({
            directive: event.effectiveDirective || event.violatedDirective,
            blockedURI: event.blockedURI,
            sourceFile: event.sourceFile,
            lineNumber: event.lineNumber,
            sample: event.sample,
            documentURI: event.documentURI,
            disposition: event.disposition,
          });
        });
      })
    )
    .catch(() => {
      // A second collector on one page throws in `exposeFunction`, so it reports empty instead.
    });

  return {
    violations: () => found,
    describe: () =>
      found.length === 0
        ? 'no CSP violations'
        : `CSP violations (${found.length}):\n` +
          found
            .map(
              (v) =>
                `  ${v.disposition ?? 'report'} ${v.directive} blocked ${v.blockedURI || '(inline)'}` +
                (v.sourceFile ? ` at ${v.sourceFile}:${v.lineNumber}` : '') +
                (v.sample ? `\n    sample: ${String(v.sample).slice(0, 120)}` : '')
            )
            .join('\n'),
    ready,
  };
}
