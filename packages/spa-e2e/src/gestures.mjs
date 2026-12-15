/** Real touch input over CDP, for gestures a mouse cannot stand in for. Chromium projects only. */

/**
 * @param {import('@playwright/test').Locator} target
 * @returns {Promise<{ x: number, y: number }>}
 */
export async function centreOf(target) {
  const box = await target.boundingBox();
  if (box === null) throw new Error('element has no bounding box: it is detached or display:none');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * A touch drag from a point by `dx` and `dy`. Only touch input consults `touch-action`. The
 * context needs `hasTouch: true`.
 *
 * @param {import('@playwright/test').Page} page
 * @param {{ x: number, y: number }} from
 * @param {{ dx?: number, dy?: number, steps?: number }} [by]
 */
export async function touchDrag(page, { x, y }, { dx = 0, dy = 0, steps = 10 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }],
      });
      // A beat between moves stops the sequence coalescing into one jump.
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ x: number, y: number }} at
 * @param {number} ms
 */
export async function touchHold(page, { x, y }, ms) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}
