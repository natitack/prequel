/** Stands in for an app's `src/lib/auth-client`, which `test-kit.test.tsx` mocks as an app does. */
export const authClient: { signOut: () => Promise<unknown> } = {
  signOut: () => Promise.reject(new Error('the real client was reached')),
};

export function useSession(): { data: unknown; isPending: boolean } {
  throw new Error('the real useSession was reached');
}
