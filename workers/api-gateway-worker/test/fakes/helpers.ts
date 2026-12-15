/** Shared helpers for the fake downstream workers in `test/fakes/`. */

/** The `/health` body a real worker returns; without it a mock reads as unhealthy. */
export function mockWorkerHealth(workerId: string): Response {
  return Response.json({
    status: 'healthy',
    workerId,
    version: '1.0',
    timestamp: new Date().toISOString(),
    responseTimeMs: 5,
  });
}
