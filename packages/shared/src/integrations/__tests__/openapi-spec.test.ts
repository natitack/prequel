/**
 * OpenAPI Spec Registration Tests
 */

import { describe, it, expect, vi } from 'vitest';
import { registerOpenApiSpec, DEFAULT_OPENAPI_CONFIG } from '../openapi-spec.js';

describe('registerOpenApiSpec', () => {
  it('should register spec at default path /openapi.json', () => {
    const mockApp = { doc: vi.fn() };

    registerOpenApiSpec(mockApp, { title: 'Test API', version: '1.0' });

    expect(mockApp.doc).toHaveBeenCalledWith('/openapi.json', {
      openapi: '3.0.0',
      info: { title: 'Test API', version: '1.0' },
    });
  });

  it('should use custom specPath when provided', () => {
    const mockApp = { doc: vi.fn() };

    registerOpenApiSpec(mockApp, {
      title: 'Test API',
      version: '1.0',
      specPath: '/api/spec.json',
    });

    expect(mockApp.doc).toHaveBeenCalledWith('/api/spec.json', expect.any(Object));
  });

  it('should include description when provided', () => {
    const mockApp = { doc: vi.fn() };

    registerOpenApiSpec(mockApp, {
      title: 'Test API',
      version: '1.0',
      description: 'A test API for testing',
    });

    expect(mockApp.doc).toHaveBeenCalledWith('/openapi.json', {
      openapi: '3.0.0',
      info: {
        title: 'Test API',
        version: '1.0',
        description: 'A test API for testing',
      },
    });
  });

  it('should not include description when not provided', () => {
    const mockApp = { doc: vi.fn() };

    registerOpenApiSpec(mockApp, { title: 'Test API', version: '1.0' });

    const callArgs = mockApp.doc.mock.calls[0][1];
    expect(callArgs.info).not.toHaveProperty('description');
  });

  it('should use correct OpenAPI version', () => {
    const mockApp = { doc: vi.fn() };

    registerOpenApiSpec(mockApp, { title: 'Test', version: '1.0' });

    const callArgs = mockApp.doc.mock.calls[0][1];
    expect(callArgs.openapi).toBe('3.0.0');
  });
});

describe('DEFAULT_OPENAPI_CONFIG', () => {
  it('should have correct default values', () => {
    expect(DEFAULT_OPENAPI_CONFIG.specVersion).toBe('3.0.0');
    expect(DEFAULT_OPENAPI_CONFIG.specPath).toBe('/openapi.json');
  });
});
