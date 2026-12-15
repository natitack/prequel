/**
 * Scalar UI Registration Tests
 */

import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import { registerScalarUI, DEFAULT_SCALAR_CONFIG, SCALAR_API_REFERENCE_CDN } from '../scalar-ui.js';

describe('registerScalarUI', () => {
  it('should register docs at default path /docs', () => {
    const mockApp = { get: vi.fn() };

    registerScalarUI(mockApp);

    expect(mockApp.get).toHaveBeenCalledWith('/docs', expect.any(Function));
  });

  it('should use custom docsPath when provided', () => {
    const mockApp = { get: vi.fn() };

    registerScalarUI(mockApp, { docsPath: '/api-docs' });

    expect(mockApp.get).toHaveBeenCalledWith('/api-docs', expect.any(Function));
  });

  it('should use custom specPath when provided', () => {
    const mockApp = { get: vi.fn() };

    registerScalarUI(mockApp, { specPath: '/api/spec.json' });

    // The handler is created with the custom spec path (passed to apiReference)
    expect(mockApp.get).toHaveBeenCalledWith('/docs', expect.any(Function));
  });

  it('should register with default saturn theme', () => {
    const mockApp = { get: vi.fn() };

    registerScalarUI(mockApp);

    expect(mockApp.get).toHaveBeenCalledOnce();
  });

  it('should accept custom theme', () => {
    const mockApp = { get: vi.fn() };

    registerScalarUI(mockApp, { theme: 'moon' });

    expect(mockApp.get).toHaveBeenCalledOnce();
  });

  it('should accept pageTitle', () => {
    const mockApp = { get: vi.fn() };

    registerScalarUI(mockApp, { pageTitle: 'My API Docs' });

    expect(mockApp.get).toHaveBeenCalledOnce();
  });
});

describe('DEFAULT_SCALAR_CONFIG', () => {
  it('should have correct default values', () => {
    expect(DEFAULT_SCALAR_CONFIG.docsPath).toBe('/docs');
    expect(DEFAULT_SCALAR_CONFIG.theme).toBe('saturn');
  });
});

describe('the /docs page script', () => {
  it('pins @scalar/api-reference to an exact version', () => {
    expect(SCALAR_API_REFERENCE_CDN).toMatch(
      /^https:\/\/cdn\.jsdelivr\.net\/npm\/@scalar\/api-reference@\d+\.\d+\.\d+$/
    );
  });

  it('loads the pinned script, never the unversioned one', async () => {
    const app = new Hono();
    registerScalarUI(app);

    const res = await app.request('/docs');
    const html = await res.text();

    expect(res.status).toBe(200);
    expect(html).toContain(`src="${SCALAR_API_REFERENCE_CDN}"`);
    expect(html).not.toMatch(/@scalar\/api-reference["']/);
  });
});
