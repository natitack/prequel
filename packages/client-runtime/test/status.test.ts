import { describe, it, expect } from 'vitest';
import {
  ApiError,
  isForbidden,
  isMaintenance,
  isNotFound,
  isUnauthorized,
  isUnavailable,
  queryRetry,
} from '../src/api/index.js';

const err = (status: number, code: string | null = null) =>
  new ApiError(status, `HTTP ${status}`, code);
const maintenance = err(503, 'maintenance');
const unconfigured = err(503, 'service_unavailable');

describe('status predicates', () => {
  it('each names exactly one status', () => {
    const cases: [number, (e: unknown) => boolean][] = [
      [401, isUnauthorized],
      [403, isForbidden],
      [404, isNotFound],
    ];
    for (const [status, predicate] of cases) {
      expect(predicate(err(status))).toBe(true);
      for (const other of [400, 401, 403, 404, 500, 503].filter((s) => s !== status)) {
        expect(predicate(err(other))).toBe(false);
      }
    }
  });

  it('splits a 503 into maintenance and unavailable', () => {
    expect(isMaintenance(maintenance)).toBe(true);
    expect(isUnavailable(maintenance)).toBe(false);
    expect(isMaintenance(unconfigured)).toBe(false);
    expect(isUnavailable(unconfigured)).toBe(true);
    expect(isForbidden(unconfigured)).toBe(false);
  });

  it('reads maintenance only on a 503', () => {
    expect(isMaintenance(new ApiError(500, 'x', null, true))).toBe(false);
  });

  it('reads any error that carries a status, as react-ui does', () => {
    expect(isForbidden({ status: 403 })).toBe(true);
    expect(isMaintenance({ status: 503, maintenance: true })).toBe(true);
    expect(isMaintenance({ status: 503, maintenance: 'true' })).toBe(false);
    expect(isUnavailable({ status: 503 })).toBe(true);
  });

  it('matches nothing without a numeric status', () => {
    for (const value of [new Error('network'), { status: '403' }, null, undefined, 'x']) {
      for (const predicate of [
        isUnauthorized,
        isForbidden,
        isNotFound,
        isUnavailable,
        isMaintenance,
      ]) {
        expect(predicate(value)).toBe(false);
      }
    }
  });
});

describe('queryRetry', () => {
  it('never retries a 4xx or any 503', () => {
    const retry = queryRetry();
    for (const error of [
      err(400),
      err(401),
      err(403),
      err(404),
      err(429),
      unconfigured,
      maintenance,
    ]) {
      expect(retry(0, error)).toBe(false);
    }
  });

  it('retries other 5xx and network failures twice by default', () => {
    const retry = queryRetry();
    for (const error of [err(500), err(502), new Error('Failed to fetch')]) {
      expect(retry(0, error)).toBe(true);
      expect(retry(1, error)).toBe(true);
      expect(retry(2, error)).toBe(false);
    }
  });

  it('takes its number of attempts', () => {
    const once = queryRetry({ attempts: 1 });
    expect(once(0, err(500))).toBe(true);
    expect(once(1, err(500))).toBe(false);
    expect(queryRetry({ attempts: 0 })(0, err(500))).toBe(false);
  });
});
