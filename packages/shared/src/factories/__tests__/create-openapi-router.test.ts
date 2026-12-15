/**
 * OpenAPI Router Factory Tests
 */

import { describe, it, expect } from 'vitest';
import { createOpenApiRouter, openApiValidationHook } from '../create-openapi-router.js';

describe('createOpenApiRouter', () => {
  it('should return an OpenAPIHono instance', () => {
    const app = createOpenApiRouter();
    expect(app).toBeDefined();
    expect(typeof app.get).toBe('function');
    expect(typeof app.post).toBe('function');
    expect(typeof app.openapi).toBe('function');
    expect(typeof app.doc).toBe('function');
  });

  it('should accept typed bindings and variables', () => {
    interface TestEnv {
      MY_VAR: string;
    }
    interface TestVars {
      userId: string;
    }
    const app = createOpenApiRouter<TestEnv, TestVars>();
    expect(app).toBeDefined();
  });

  it('should handle routes with trailing slashes (strict: false)', async () => {
    const app = createOpenApiRouter();
    app.get('/test', (c) => c.json({ ok: true }));

    const res1 = await app.request('/test');
    const res2 = await app.request('/test/');

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
  });
});

describe('openApiValidationHook', () => {
  it('should return 422 for validation failures', () => {
    const mockJson = vi.fn().mockReturnValue(new Response());
    const mockContext = { json: mockJson };
    const result = {
      success: false,
      error: {
        name: 'ZodError',
        issues: [{ path: ['name'], message: 'Required' }],
      },
    };

    openApiValidationHook(result, mockContext);

    expect(mockJson).toHaveBeenCalledWith(
      {
        success: false,
        error: {
          name: 'ZodError',
          issues: [{ path: ['name'], message: 'Required' }],
        },
      },
      422
    );
  });

  it('should return undefined for successful validation', () => {
    const mockContext = { json: vi.fn() };
    const result = openApiValidationHook({ success: true }, mockContext);
    expect(result).toBeUndefined();
    expect(mockContext.json).not.toHaveBeenCalled();
  });

  it('should handle missing error fields gracefully', () => {
    const mockJson = vi.fn().mockReturnValue(new Response());
    const mockContext = { json: mockJson };
    const result = { success: false };

    openApiValidationHook(result, mockContext);

    expect(mockJson).toHaveBeenCalledWith(
      {
        success: false,
        error: {
          name: 'ValidationError',
          issues: [],
        },
      },
      422
    );
  });
});
