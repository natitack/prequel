import { ErrorState } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

const noop = () => {};

/** A failure a retry can fix: what went wrong, and the button. */

export function Default() {
  return (
    <div className="w-full max-w-md">
      <ErrorState description="The request timed out." onRetry={noop} />
    </div>
  );
}

/** 401 is a state of the visitor, not a failure: a warning, and no retry. */
export function SignedOut() {
  return (
    <div className="w-full max-w-md">
      <ErrorState status={401} onRetry={noop} />
    </div>
  );
}

/** 403: signed in, and not on the list. Informational, and no retry. */
export function Private() {
  return (
    <div className="w-full max-w-md">
      <ErrorState status={403} onRetry={noop} />
    </div>
  );
}

/** 503: the deployment is missing configuration, which may be fixed by the time of a retry. */
export function NotConfigured() {
  return (
    <div className="w-full max-w-md">
      <ErrorState status={503} onRetry={noop} />
    </div>
  );
}

/** 503 from a maintenance gate: the product is down on purpose, and back shortly. */
export function Maintenance() {
  return (
    <div className="w-full max-w-md">
      <ErrorState status={503} maintenance onRetry={noop} />
    </div>
  );
}

/** A product replaces the copy a status picks, and keeps the tone. */
export function OwnCopy() {
  return (
    <div className="w-full max-w-md">
      <ErrorState
        status={403}
        title="Restricted"
        description="This dashboard is limited to the platform owners."
      />
    </div>
  );
}
