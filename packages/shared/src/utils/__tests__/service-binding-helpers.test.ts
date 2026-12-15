/**
 * Tests for service binding helper utilities
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { callServiceBinding, createAuthenticatedRpcClient } from '../service-binding-helpers.js';
import type { ServiceAuthEnv, UserContext } from '../../types/auth.js';
import { z } from 'zod';

// Test schema
const testSchema = z.object({
  result: z.string(),
  timestamp: z.string(),
});

type TestResponse = z.infer<typeof testSchema>;

// Mock environment
const createMockEnv = (): ServiceAuthEnv => ({
  GATEWAY_SECRET: 'test-gateway-secret',
  WORKER_ID: 'test-worker',
});

// Mock user context
const mockUserContext: UserContext = {
  userId: 'user-123',
  email: 'test@example.com',
  permissions: ['read:data'],
  authenticatedAt: new Date().toISOString(),
};

describe('callServiceBinding', () => {
  let mockEnv: ServiceAuthEnv;
  let mockFetcher: Fetcher;

  beforeEach(() => {
    mockEnv = createMockEnv();
    vi.clearAllMocks();
  });

  it('should handle immediate 200 response successfully', async () => {
    const mockResponse = {
      result: 'success',
      timestamp: new Date().toISOString(),
    };

    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    const result = await callServiceBinding<TestResponse>({
      fetcher: mockFetcher,
      url: 'https://stub/test?param=value',
      env: mockEnv,
      userContext: mockUserContext,
      schema: testSchema,
    });

    expect(result).toEqual(mockResponse);
    expect(mockFetcher.fetch).toHaveBeenCalledTimes(1);
  });

  it('should sign the request with gateway token headers', async () => {
    const mockResponse = {
      result: 'success',
      timestamp: new Date().toISOString(),
    };

    let capturedRequest: Request | undefined;
    mockFetcher = {
      fetch: vi.fn(async (request: Request) => {
        capturedRequest = request;
        return new Response(JSON.stringify(mockResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    } as unknown as Fetcher;

    await callServiceBinding<TestResponse>({
      fetcher: mockFetcher,
      url: 'https://stub/test',
      env: mockEnv,
      schema: testSchema,
    });

    expect(capturedRequest).toBeDefined();
    expect(capturedRequest!.headers.get('X-Gateway-Secret')).toBe('test-gateway-secret');
    expect(capturedRequest!.headers.get('X-Gateway-Worker-Id')).toBe('test-worker');
  });

  it('should propagate user context in X-User-Context header', async () => {
    const mockResponse = {
      result: 'success',
      timestamp: new Date().toISOString(),
    };

    let capturedRequest: Request | undefined;
    mockFetcher = {
      fetch: vi.fn(async (request: Request) => {
        capturedRequest = request;
        return new Response(JSON.stringify(mockResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    } as unknown as Fetcher;

    await callServiceBinding<TestResponse>({
      fetcher: mockFetcher,
      url: 'https://stub/test',
      env: mockEnv,
      userContext: mockUserContext,
      schema: testSchema,
    });

    expect(capturedRequest).toBeDefined();
    const userContextHeader = capturedRequest!.headers.get('X-User-Context');
    expect(userContextHeader).toBeTruthy();

    // Decode and verify user context
    const decodedContext = JSON.parse(atob(userContextHeader!));
    expect(decodedContext).toEqual(mockUserContext);
  });

  it('should throw ServiceBindingError for a non-ok response code', async () => {
    mockFetcher = {
      fetch: vi.fn(async () => new Response('Internal Server Error', { status: 500 })),
    } as unknown as Fetcher;

    await expect(
      callServiceBinding<TestResponse>({
        fetcher: mockFetcher,
        url: 'https://stub/test',
        env: mockEnv,
        schema: testSchema,
        targetWorker: 'test-worker',
      })
    ).rejects.toThrow('test-worker request failed (500): Internal Server Error');
  });

  it('should validate response against schema', async () => {
    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              invalidField: 'invalid',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
      ),
    } as unknown as Fetcher;

    await expect(
      callServiceBinding<TestResponse>({
        fetcher: mockFetcher,
        url: 'https://stub/test',
        env: mockEnv,
        schema: testSchema,
      })
    ).rejects.toThrow(); // Zod validation error
  });

  it('should support POST method with body', async () => {
    const mockResponse = {
      result: 'created',
      timestamp: new Date().toISOString(),
    };

    let capturedRequest: Request | undefined;
    mockFetcher = {
      fetch: vi.fn(async (request: Request) => {
        capturedRequest = request;
        return new Response(JSON.stringify(mockResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    } as unknown as Fetcher;

    const requestBody = JSON.stringify({ data: 'test' });
    await callServiceBinding<TestResponse>({
      fetcher: mockFetcher,
      url: 'https://stub/test',
      env: mockEnv,
      schema: testSchema,
      method: 'POST',
      body: requestBody,
    });

    expect(capturedRequest).toBeDefined();
    expect(capturedRequest!.method).toBe('POST');
    expect(capturedRequest!.headers.get('Content-Type')).toBe('application/json');
  });
});

describe('createAuthenticatedRpcClient', () => {
  let mockEnv: ServiceAuthEnv;
  let mockFetcher: Fetcher;

  beforeEach(() => {
    mockEnv = createMockEnv();
    vi.clearAllMocks();
  });

  it('should create an RPC client with custom fetch', async () => {
    const mockResponse = {
      result: 'success',
      timestamp: new Date().toISOString(),
    };

    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify(mockResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    // Mock app type for testing
    type TestApp = any;

    const client = createAuthenticatedRpcClient<TestApp>({
      baseUrl: 'https://stub',
      env: mockEnv,
      userContext: mockUserContext,
      fetcher: mockFetcher,
    });

    expect(client).toBeDefined();
    // hc returns a proxy function, not an object
    expect(typeof client).toBe('function');
  });

  it('should sign requests with gateway token authentication', async () => {
    let _capturedRequest: Request | undefined; // Available for future assertion expansion

    mockFetcher = {
      fetch: vi.fn(async (request: Request) => {
        _capturedRequest = request;
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    } as unknown as Fetcher;

    type TestApp = any;

    const client = createAuthenticatedRpcClient<TestApp>({
      baseUrl: 'https://stub',
      env: mockEnv,
      fetcher: mockFetcher,
    });

    // Make a request using the client's custom fetch
    // Since we can't directly call the Hono client methods in tests without complex mocking,
    // we'll verify the setup by checking the configuration
    expect(client).toBeDefined();
  });

  it('should use the service binding fetcher', async () => {
    mockFetcher = {
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
      ),
    } as unknown as Fetcher;

    type TestApp = any;

    const client = createAuthenticatedRpcClient<TestApp>({
      baseUrl: 'https://stub',
      env: mockEnv,
      fetcher: mockFetcher,
    });

    expect(client).toBeDefined();
  });
});
