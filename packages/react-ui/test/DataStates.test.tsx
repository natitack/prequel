import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Inbox } from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  InlineError,
  LoadingState,
  QueryBody,
  errorStatus,
  type QueryLike,
} from '../src/components/DataStates';

class HttpError extends Error {
  constructor(
    readonly status: number,
    message = `HTTP ${status}`
  ) {
    super(message);
  }
}

const loaded = <T,>(data: T): QueryLike<T> => ({ isPending: false, error: null, data });
const failed = (error: unknown, refetch?: () => unknown): QueryLike<string[]> => ({
  isPending: false,
  isError: true,
  error,
  data: undefined,
  refetch,
});

describe('LoadingState', () => {
  it('is a status region that says what it is doing', () => {
    render(<LoadingState />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('takes its own label', () => {
    render(<LoadingState label="Syncing" />);
    expect(screen.getByRole('status')).toHaveTextContent('Syncing');
  });
});

describe('EmptyState', () => {
  it('renders a title alone', () => {
    const { container } = render(<EmptyState title="No sessions yet" />);
    expect(screen.getByText('No sessions yet')).toBeInTheDocument();
    expect(container.querySelectorAll('p')).toHaveLength(1);
    expect(container.querySelector('svg')).toBeNull();
  });

  it('renders the description, a decorative icon and the action', () => {
    const { container } = render(
      <EmptyState
        title="No workouts"
        description="Log one to see it here."
        icon={Inbox}
        action={<button type="button">Log a workout</button>}
      />
    );
    expect(screen.getByText('Log one to see it here.')).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: 'Log a workout' })).toBeInTheDocument();
  });

  it('frames itself only as outline', () => {
    const { container, rerender } = render(<EmptyState title="Nothing" />);
    expect(container.firstElementChild).not.toHaveClass('border-dashed');
    rerender(<EmptyState title="Nothing" variant="outline" />);
    expect(container.firstElementChild).toHaveClass('border-dashed', 'rounded-surface');
  });
});

describe('ErrorState', () => {
  it('is an alert with generic copy and a retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('offers no retry without a handler', () => {
    render(<ErrorState description="The server said no." />);
    expect(screen.getByRole('alert')).toHaveTextContent('The server said no.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    [401, 'Signed out', 'bg-warning-3'],
    [403, 'Private', 'bg-info-3'],
  ])('says what a %i means and offers no retry', (status, title, tone) => {
    render(<ErrorState status={status} onRetry={() => {}} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveClass(tone);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('says a 503 is a deployment that is not configured, and can retry', () => {
    render(<ErrorState status={503} onRetry={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Not available');
    expect(screen.getByRole('alert')).toHaveTextContent('not configured');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('says maintenance is maintenance, whatever the status, and can retry', () => {
    render(<ErrorState status={503} maintenance onRetry={() => {}} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Down for maintenance');
    expect(alert).toHaveTextContent('Back shortly.');
    expect(alert).not.toHaveTextContent('not configured');
    expect(alert).toHaveClass('bg-warning-3');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('paints an unknown status as an error', () => {
    render(<ErrorState status={500} />);
    expect(screen.getByRole('alert')).toHaveClass('bg-destructive-3');
  });

  it('lets the caller replace the copy a status picks', () => {
    render(<ErrorState status={403} title="Restricted" description="Owners only." />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Restricted');
    expect(alert).toHaveTextContent('Owners only.');
    expect(alert).not.toHaveTextContent('Private');
  });
});

describe('InlineError', () => {
  it('renders nothing without an error', () => {
    const { container } = render(<InlineError error={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the message of an Error, or a string as it is', () => {
    const { rerender } = render(<InlineError error={new Error('Name is taken')} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Name is taken');
    rerender(<InlineError error="Too long" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Too long');
  });

  it('falls back when the error carries no message', () => {
    render(<InlineError error={{ code: 409 }} fallback="Could not save." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save.');
  });
});

describe('errorStatus', () => {
  it('reads a numeric status and nothing else', () => {
    expect(errorStatus(new HttpError(503))).toBe(503);
    expect(errorStatus({ status: '503' })).toBeUndefined();
    expect(errorStatus(new Error('plain'))).toBeUndefined();
    expect(errorStatus(null)).toBeUndefined();
    expect(errorStatus('503')).toBeUndefined();
  });
});

describe('QueryBody', () => {
  const children = (rows: string[]) => (
    <ul>
      {rows.map((row) => (
        <li key={row}>{row}</li>
      ))}
    </ul>
  );

  it('shows loading before anything else, even with stale data', () => {
    render(
      <QueryBody query={{ isPending: true, error: new Error('old'), data: ['a'] }}>
        {children}
      </QueryBody>
    );
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('takes a replacement for the loading state', () => {
    render(
      <QueryBody query={{ isPending: true, error: null, data: undefined }} loading={<p>Bones</p>}>
        {children}
      </QueryBody>
    );
    expect(screen.getByText('Bones')).toBeInTheDocument();
  });

  it('shows the error message and retries through refetch', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    render(<QueryBody query={failed(new Error('Network down'), refetch)}>{children}</QueryBody>);
    expect(screen.getByRole('alert')).toHaveTextContent('Network down');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('shows an error that sits beside data', () => {
    render(
      <QueryBody query={{ isPending: false, error: new Error('Refresh failed'), data: ['a'] }}>
        {children}
      </QueryBody>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Refresh failed');
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('reads the status off the error and keeps the transport wording out', () => {
    render(<QueryBody query={failed(new HttpError(403, 'Forbidden'))}>{children}</QueryBody>);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Private');
    expect(alert).not.toHaveTextContent('Forbidden');
  });

  it('reads maintenance off the error, and nothing but `true` counts', () => {
    const down = Object.assign(new HttpError(503, 'GET /x failed with 503'), { maintenance: true });
    const { rerender } = render(<QueryBody query={failed(down)}>{children}</QueryBody>);
    expect(screen.getByRole('alert')).toHaveTextContent('Down for maintenance');
    expect(screen.getByRole('alert')).not.toHaveTextContent('failed with');

    const unconfigured = Object.assign(new HttpError(503), { maintenance: 'yes' });
    rerender(<QueryBody query={failed(unconfigured)}>{children}</QueryBody>);
    expect(screen.getByRole('alert')).toHaveTextContent('Not available');
  });

  it('lets renderError replace one error and leave the rest', () => {
    const renderError = (error: unknown) =>
      errorStatus(error) === 404 ? <p>No such trace</p> : undefined;
    const { rerender } = render(
      <QueryBody query={failed(new HttpError(404))} renderError={renderError}>
        {children}
      </QueryBody>
    );
    expect(screen.getByText('No such trace')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    rerender(
      <QueryBody query={failed(new HttpError(500, 'Boom'))} renderError={renderError}>
        {children}
      </QueryBody>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Boom');
  });

  it('shows empty for an empty array, and for what isEmpty says is nothing', () => {
    const empty = <p>Nothing here</p>;
    const { rerender } = render(
      <QueryBody query={loaded<string[]>([])} empty={empty}>
        {children}
      </QueryBody>
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();

    rerender(
      <QueryBody
        query={loaded({ rows: [] as string[] })}
        isEmpty={(data) => data.rows.length === 0}
        empty={empty}
      >
        {(data) => <p>{data.rows.length} rows</p>}
      </QueryBody>
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.queryByText('0 rows')).not.toBeInTheDocument();
  });

  it('hands empty data to children when no empty state is given', () => {
    render(
      <QueryBody query={loaded<string[]>([])}>{(rows) => <p>{rows.length} rows</p>}</QueryBody>
    );
    expect(screen.getByText('0 rows')).toBeInTheDocument();
  });

  it('never calls children without data', () => {
    const spy = vi.fn(() => null);
    const { container } = render(
      <QueryBody query={{ isPending: false, error: null, data: undefined }}>{spy}</QueryBody>
    );
    expect(spy).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('renders loaded data', () => {
    render(
      <QueryBody query={loaded(['a', 'b'])} empty={<p>Nothing here</p>}>
        {children}
      </QueryBody>
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('Nothing here')).not.toBeInTheDocument();
  });
});
