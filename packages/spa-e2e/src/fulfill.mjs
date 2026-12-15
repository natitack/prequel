/**
 * Answers a routed request with a JSON body.
 *
 * @param {import('@playwright/test').Route} route
 * @param {unknown} body
 * @param {number} [status]
 */
export function fulfillJson(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
