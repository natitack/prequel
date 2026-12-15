import { ErrorBoundary, Button, Card, CardContent, CardHeader } from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'column',
  audit: {
    console:
      'the subject cannot be previewed without a child that throws, and React ' +
      'logs every caught render error — the noise IS the story',
  },
};

// The root boundary the SPAs mount: a render throw with no fallback unmounts the whole tree.
// The stories throw on purpose, so React logs the caught errors to the console; that is expected.
function Boom({ message }: { message: string }): never {
  throw new Error(message);
}

const noop = () => {};

/** The default panel: a `role="alert"`, the message, and a reset affordance. */
export function Default() {
  return (
    <ErrorBoundary onError={noop}>
      <Boom message="Could not parse the activity feed response." />
    </ErrorBoundary>
  );
}

/** `label` names the surface that failed, rather than the generic wording. */
export function WithLabel() {
  return (
    <ErrorBoundary label="Notes list" onError={noop}>
      <Boom message="upstream returned 503" />
    </ErrorBoundary>
  );
}

/** The message renders; the stack never does, since it can carry a path or a query. */
export function LongMessage() {
  return (
    <ErrorBoundary label="Report" onError={noop}>
      <Boom message="Failed to render chart directive `data-chart` — expected a `series` array with at least one entry, received an empty object." />
    </ErrorBoundary>
  );
}

/** `fallback` replaces the panel, so an app can show a route-aware state instead. */
export function CustomFallback() {
  return (
    <ErrorBoundary
      onError={noop}
      fallback={(error, reset) => (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-neutral-12">This week is unavailable</h3>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <p className="text-sm text-neutral-11">{error.message}</p>
              <Button variant="outline" color="neutral" size="sm" onClick={reset}>
                Try again
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    >
      <Boom message="the weekly rollup query timed out" />
    </ErrorBoundary>
  );
}

/** No error: the boundary is invisible and renders its children untouched. */
export function Healthy() {
  return (
    <ErrorBoundary label="Notes list" onError={noop}>
      <Card>
        <CardContent>
          <p className="text-sm text-neutral-11">
            Nothing threw, so the boundary renders its children and adds no markup of its own.
          </p>
        </CardContent>
      </Card>
    </ErrorBoundary>
  );
}
