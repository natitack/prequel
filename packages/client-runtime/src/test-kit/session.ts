import { vi, type Mock } from 'vitest';

/** The signed-in subset most suites pass — not Better Auth's whole session type. */
export interface MockSessionData {
  user: { id: string; email: string; name?: string };
  session?: { id: string };
}

export interface MockSessionState<TData> {
  data: TData | null;
  isPending: boolean;
  error: null;
}

const signedOutState = <TData>(): MockSessionState<TData> => ({
  data: null,
  isPending: false,
  error: null,
});

type UseSessionMock<TData> = Mock<() => MockSessionState<TData>>;

/** A `useSession` mock, signed-out until a test says otherwise. Typed through `TData`. */
export function createUseSessionMock<TData = MockSessionData>(): Mock<
  () => MockSessionState<TData>
> {
  return vi.fn(signedOutState<TData>);
}

/** Puts a `useSession` mock back to signed-out; `mockReset` alone leaves it `undefined`. */
export function resetUseSessionMock<TData>(mock: UseSessionMock<TData>): void {
  mock.mockReset();
  mock.mockImplementation(signedOutState<TData>);
}

/** Signs `mock` in as `data`, by default `owner@example.com`, until the test ends. */
export function signedIn(
  mock: UseSessionMock<MockSessionData>,
  data: MockSessionData = { user: { id: 'u1', email: 'owner@example.com' } }
): void {
  mock.mockReturnValue({ data, isPending: false, error: null });
}

export function signedOut<TData>(mock: UseSessionMock<TData>): void {
  mock.mockReturnValue(signedOutState<TData>());
}

export function sessionPending<TData>(mock: UseSessionMock<TData>): void {
  mock.mockReturnValue({ data: null, isPending: true, error: null });
}

export interface AuthClientMockOptions {
  /** Include the passkey surface `<PasskeyManager>` reads and writes. Default true. */
  passkeys?: boolean;
}

/** The `authClient` half of an app's `vi.mock` of its auth client. */
export function createAuthClientMock({ passkeys = true }: AuthClientMockOptions = {}) {
  return {
    signIn: {
      passkey: vi.fn().mockResolvedValue({ error: null }),
      magicLink: vi.fn().mockResolvedValue({ error: null }),
    },
    ...(passkeys && {
      passkey: {
        listUserPasskeys: vi.fn().mockResolvedValue({ data: [] }),
        addPasskey: vi.fn().mockResolvedValue(undefined),
        updatePasskey: vi.fn().mockResolvedValue({}),
        deletePasskey: vi.fn().mockResolvedValue({}),
      },
    }),
    signOut: vi.fn().mockResolvedValue({}),
  };
}
