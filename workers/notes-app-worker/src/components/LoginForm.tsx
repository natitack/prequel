/**
 * Sign-in for Notes, through the shared descriptor-driven `<SignIn>`.
 * Invite-only: the gateway sends a link only to the owners in `NOTES_OWNER_EMAILS`
 * and the addresses they invite, and answers every other address identically.
 * `AUTH_CONFIG` mirrors this product's manifest entry, which `GET /api/auth/config` also serves.
 */
import { SignIn, type AuthConfigDescriptor } from '@workers/client-runtime/auth-ui';
import { authClient } from '../lib/auth-client';

const AUTH_CONFIG: AuthConfigDescriptor = {
  realm: 'notes',
  productName: 'Notes',
  methods: ['magic-link', 'passkey'],
  signInMode: 'invite-only',
};

export function LoginForm() {
  return <SignIn auth={authClient} config={AUTH_CONFIG} />;
}
