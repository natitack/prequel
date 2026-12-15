import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { jsonResponse } from '@workers/react-ui/test-setup';
import { useAuthConfig, resetAuthConfigCache } from '../src/auth-ui/index.js';
import type { AuthConfigDescriptor } from '../src/auth-ui/index.js';

const descriptor: AuthConfigDescriptor = {
  realm: 'probe-app',
  productName: 'Probe App',
  methods: ['passkey', 'magic-link'],
  signInMode: 'allowlist',
};

/** Tiny probe that surfaces the hook's state as text for assertions. */
function Probe() {
  const { data, error, loading } = useAuthConfig();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="realm">{data?.realm ?? ''}</span>
      <span data-testid="error">{error?.message ?? ''}</span>
    </div>
  );
}

const okResponse = () => jsonResponse(descriptor);

beforeEach(() => {
  vi.clearAllMocks();
  resetAuthConfigCache();
});
afterEach(() => vi.unstubAllGlobals());

describe('useAuthConfig', () => {
  it('resolves the descriptor on a successful fetch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okResponse()));
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('realm')).toHaveTextContent('probe-app'));
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('error')).toHaveTextContent('');
  });

  it('surfaces an error when the response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, 503)));
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent(/503/));
    expect(screen.getByTestId('realm')).toHaveTextContent('');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('fails soft, coercing a non-Error rejection into an Error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue('network down'));
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('network down'));
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('single-flights: two consumers trigger exactly one fetch', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    render(
      <div>
        <Probe />
        <Probe />
      </div>
    );
    await waitFor(() => expect(screen.getAllByTestId('realm')[0]).toHaveTextContent('probe-app'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
