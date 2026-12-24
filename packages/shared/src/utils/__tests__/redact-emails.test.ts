import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { redactEmail, redactEmailsInText } from '../structured-logger.js';

/** What an address is, stated as the quadratic expression the scan stands in for. */
const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

describe('redactEmailsInText', () => {
  it.each([
    ['mail to ada@example.com failed', 'mail to a***@example.com failed'],
    ['<ada@example.com>, bob@b.co.uk.', '<a***@example.com>, b***@b.co.uk.'],
    ['a@b.com_x@y.com', 'a***@b.com_***@y.com'],
    ['no address @ all, nor user@localhost', 'no address @ all, nor user@localhost'],
    ['', ''],
    [null, ''],
    [undefined, ''],
  ])('redacts %j', (text, expected) => {
    expect(redactEmailsInText(text)).toBe(expected);
  });

  it('agrees with the address pattern on any short text', async () => {
    const text = fc
      .array(fc.constantFrom('a', 'Z', '7', '.', '@', '-', '_', '%', '+', ' ', 'é', 'co'), {
        maxLength: 24,
      })
      .map((parts) => parts.join(''));
    await fc.assert(
      fc.property(text, (value) => {
        expect(redactEmailsInText(value)).toBe(value.replace(ADDRESS, (m) => redactEmail(m)));
      }),
      { numRuns: 5000 }
    );
  });

  it.each([
    ['local characters with no @', '%'.repeat(100_000)],
    ['@ signs', 'a@'.repeat(50_000)],
    ['dots in a domain', `a@${'b.'.repeat(50_000)}`],
  ])('reads a long run of %s in linear time', (_name, text) => {
    const start = performance.now();
    redactEmailsInText(text);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
