import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import {
  ApiError,
  NotFoundError,
  ServiceBindingError,
  handleApiError,
  handleApiErrorWithTrace,
  notFoundResponse,
  badRequestResponse,
  forbiddenResponse,
  withErrorHandler,
  zodIssueErrorResponse,
} from '../error-handling.js';

describe('Error Handling Utilities', () => {
  // Create a test Hono app context
  function createTestContext() {
    const app = new Hono();
    let capturedResponse: { body: unknown; status: number } | null = null;

    // Create a mock context
    const mockContext = {
      json: vi.fn((body: unknown, status?: number) => {
        capturedResponse = { body, status: status || 200 };
        return new Response(JSON.stringify(body), {
          status: status || 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    };

    return { app, context: mockContext as any, getCaptured: () => capturedResponse };
  }

  describe('NotFoundError', () => {
    it('should create an error with the correct message', () => {
      const error = new NotFoundError('Resource not found');
      expect(error.message).toBe('Resource not found');
      expect(error.name).toBe('NotFoundError');
    });

    it('should be an instance of Error', () => {
      const error = new NotFoundError('Test');
      expect(error).toBeInstanceOf(Error);
    });
  });

  describe('ApiError', () => {
    it('should create an error with default status code', () => {
      const error = new ApiError('Something went wrong');
      expect(error.message).toBe('Something went wrong');
      expect(error.statusCode).toBe(500);
      expect(error.name).toBe('ApiError');
    });

    it('should accept custom status code', () => {
      const error = new ApiError('Not found', 404);
      expect(error.statusCode).toBe(404);
    });

    it('should accept details', () => {
      const error = new ApiError('Bad request', 400, 'Missing required field');
      expect(error.details).toBe('Missing required field');
    });
  });

  describe('handleApiError', () => {
    it('should handle ApiError with custom status', () => {
      const { context, getCaptured } = createTestContext();
      const error = new ApiError('Custom error', 422, 'Extra info');

      handleApiError(context, error, 'Fallback message');

      const captured = getCaptured();
      expect(captured?.status).toBe(422);
      expect(captured?.body).toEqual({ error: 'Custom error', details: 'Extra info' });
    });

    it('should handle ApiError without details', () => {
      const { context, getCaptured } = createTestContext();
      const error = new ApiError('No details', 400);

      handleApiError(context, error, 'Fallback');

      const captured = getCaptured();
      expect(captured?.body).toEqual({ error: 'No details' });
    });

    it('should handle standard Error', () => {
      const { context, getCaptured } = createTestContext();
      const error = new Error('Standard error');

      handleApiError(context, error, 'Operation failed');

      const captured = getCaptured();
      expect(captured?.status).toBe(500);
      expect(captured?.body).toEqual({
        error: 'Operation failed',
        details: 'Standard error',
      });
    });

    it('should handle unknown error types', () => {
      const { context, getCaptured } = createTestContext();

      handleApiError(context, 'string error', 'Unknown error');

      const captured = getCaptured();
      expect(captured?.status).toBe(500);
      expect(captured?.body).toEqual({ error: 'Unknown error' });
    });
  });

  describe('notFoundResponse', () => {
    it('should return 404 with error message', () => {
      const { context, getCaptured } = createTestContext();

      notFoundResponse(context, 'Resource not found');

      const captured = getCaptured();
      expect(captured?.status).toBe(404);
      expect(captured?.body).toEqual({ error: 'Resource not found' });
    });
  });

  describe('badRequestResponse', () => {
    it('should return 400 with error message', () => {
      const { context, getCaptured } = createTestContext();

      badRequestResponse(context, 'Invalid input');

      const captured = getCaptured();
      expect(captured?.status).toBe(400);
      expect(captured?.body).toEqual({ error: 'Invalid input' });
    });

    it('should include details when provided', () => {
      const { context, getCaptured } = createTestContext();

      badRequestResponse(context, 'Validation failed', 'Missing required field: name');

      const captured = getCaptured();
      expect(captured?.body).toEqual({
        error: 'Validation failed',
        details: 'Missing required field: name',
      });
    });
  });

  describe('forbiddenResponse', () => {
    it('should return 403 with error message', () => {
      const { context, getCaptured } = createTestContext();

      forbiddenResponse(context, 'Access denied');

      const captured = getCaptured();
      expect(captured?.status).toBe(403);
      expect(captured?.body).toEqual({ error: 'Access denied' });
    });

    it('should include details when provided', () => {
      const { context, getCaptured } = createTestContext();

      forbiddenResponse(
        context,
        'Cannot delete system page',
        'This page is required for the application'
      );

      const captured = getCaptured();
      expect(captured?.body).toEqual({
        error: 'Cannot delete system page',
        details: 'This page is required for the application',
      });
    });
  });

  describe('withErrorHandler', () => {
    it('should pass through successful responses', async () => {
      const { context } = createTestContext();
      const handler = withErrorHandler('Error', async (c) => {
        return c.json({ success: true });
      });

      const response = await handler(context);
      const data = await response.json();

      expect(data).toEqual({ success: true });
    });

    it('should catch and handle errors', async () => {
      const { context, getCaptured } = createTestContext();
      const handler = withErrorHandler('Operation failed', async () => {
        throw new Error('Something broke');
      });

      await handler(context);

      const captured = getCaptured();
      expect(captured?.status).toBe(500);
      expect(captured?.body).toEqual({
        error: 'Operation failed',
        details: 'Something broke',
      });
    });

    it('should handle ApiError correctly', async () => {
      const { context, getCaptured } = createTestContext();
      const handler = withErrorHandler('Fallback', async () => {
        throw new ApiError('Not found', 404);
      });

      await handler(context);

      const captured = getCaptured();
      expect(captured?.status).toBe(404);
      expect(captured?.body).toEqual({ error: 'Not found' });
    });
  });

  describe('ServiceBindingError', () => {
    it('should store downstream error context', () => {
      const downstreamError = {
        error: 'Not found',
        traceId: 'trace-123',
        source: 'cms-worker',
        chain: [{ worker: 'cms-worker', error: 'Resource missing' }],
      };

      const error = new ServiceBindingError(
        'CMS request failed (404)',
        404,
        downstreamError,
        'cms-worker'
      );

      expect(error.message).toBe('CMS request failed (404)');
      expect(error.statusCode).toBe(404);
      expect(error.downstreamError).toEqual(downstreamError);
      expect(error.targetWorker).toBe('cms-worker');
      expect(error.name).toBe('ServiceBindingError');
      expect(error).toBeInstanceOf(Error);
    });
  });

  describe('handleApiErrorWithTrace', () => {
    it('should handle ServiceBindingError and preserve error chain', () => {
      const { context, getCaptured } = createTestContext();

      const downstreamError = {
        error: 'Data not found',
        details: 'No record with that ID',
        traceId: 'trace-abc',
        source: 'cms-worker',
        chain: [{ worker: 'cms-worker', error: 'Data not found' }],
      };

      const error = new ServiceBindingError(
        'CMS request failed (404)',
        404,
        downstreamError,
        'cms-worker'
      );

      handleApiErrorWithTrace(context, error, 'Fallback message', 'trace-abc', 'api-gateway');

      const captured = getCaptured();
      expect(captured?.status).toBe(404);
      expect(captured?.body).toMatchObject({
        error: 'CMS request failed (404)',
        details: 'No record with that ID',
        traceId: 'trace-abc',
        source: 'api-gateway',
        chain: [
          { worker: 'api-gateway', error: null },
          { worker: 'cms-worker', error: 'Data not found' },
        ],
      });
    });

    it('should handle ServiceBindingError without existing chain', () => {
      const { context, getCaptured } = createTestContext();

      const downstreamError = {
        error: 'Server error',
      };

      const error = new ServiceBindingError(
        'Worker failed (500)',
        500,
        downstreamError,
        'notes-worker'
      );

      handleApiErrorWithTrace(context, error, 'Fallback', 'trace-xyz');

      const captured = getCaptured();
      expect(captured?.status).toBe(500);
      // When chain is undefined, it should default to empty array
      const body = captured?.body as any;
      expect(body.chain).toBeDefined();
      expect(body.chain[0]).toEqual({ worker: 'unknown', error: null });
    });

    it('should handle ApiError with trace context', () => {
      const { context, getCaptured } = createTestContext();
      const error = new ApiError('Bad input', 400, 'Missing field: name');

      handleApiErrorWithTrace(context, error, 'Fallback', 'trace-123', 'my-worker');

      const captured = getCaptured();
      expect(captured?.status).toBe(400);
      expect(captured?.body).toMatchObject({
        error: 'Bad input',
        details: 'Missing field: name',
        traceId: 'trace-123',
        source: 'my-worker',
      });
    });

    it('should handle standard Error with trace context', () => {
      const { context, getCaptured } = createTestContext();
      const error = new Error('Connection refused');

      handleApiErrorWithTrace(context, error, 'Service unavailable', 'trace-456', 'api-worker');

      const captured = getCaptured();
      expect(captured?.status).toBe(500);
      expect(captured?.body).toMatchObject({
        error: 'Service unavailable',
        details: 'Connection refused',
        traceId: 'trace-456',
        source: 'api-worker',
      });
    });

    it('should handle unknown error types with trace context', () => {
      const { context, getCaptured } = createTestContext();

      handleApiErrorWithTrace(context, 42, 'Unknown failure', 'trace-789', 'my-worker');

      const captured = getCaptured();
      expect(captured?.status).toBe(500);
      expect(captured?.body).toMatchObject({
        error: 'Unknown failure',
        traceId: 'trace-789',
        source: 'my-worker',
      });
    });
  });

  describe('zodIssueErrorResponse', () => {
    it('returns {error:"validation_error", details} as an array, at 400', () => {
      const { context, getCaptured } = createTestContext();
      const zodError = {
        issues: [{ path: ['message'], message: 'Required', code: 'invalid_type' }],
      };

      zodIssueErrorResponse(context, zodError);

      const captured = getCaptured();
      expect(captured?.status).toBe(400);
      expect(captured?.body).toEqual({ error: 'validation_error', details: zodError.issues });
    });

    it('keeps details as an array even with zero issues', () => {
      const { context, getCaptured } = createTestContext();
      zodIssueErrorResponse(context, { issues: [] });
      expect(getCaptured()?.body).toEqual({ error: 'validation_error', details: [] });
    });
  });
});
