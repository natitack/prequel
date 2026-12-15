/**
 * SignIn: a descriptor-driven sign-in card shared across products. The descriptor from
 * `GET /auth/config` chooses the methods and copy. No product may sign up openly, so there is no
 * registration path.
 */

import { useEffect, useState } from 'react';
import { Fingerprint, Mail } from 'lucide-react';
import { Alert, Button, Card, CardContent, Input, Spinner } from '@workers/react-ui';
import type { AuthConfigDescriptor, SignInClient } from './types.js';
import { useAuthConfig, type UseAuthConfigResult } from './use-auth-config.js';

export interface SignInProps {
  /** Better Auth client (apps pass `authClient`, or an adapter of the same shape). */
  auth: SignInClient;
  /** Explicit descriptor. Omit to self-fetch from `/api/auth/config`. */
  config?: AuthConfigDescriptor;
  /** Post-sign-in redirect target for magic links (default '/'). */
  callbackURL?: string;
  /** Heading override. Defaults to "Sign in". */
  title?: string;
  /** Subtitle override. Defaults derived from the descriptor. */
  subtitle?: string;
  /** External error to display (e.g. from the app's own auth state), overrides internal. */
  error?: string | null;
  /** Fired after a successful passkey sign-in. */
  onSignedIn?: () => void;
  /** Fired after a magic-link send. */
  onMagicLinkSent?: (email: string) => void;
  className?: string;
}

type Status =
  { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };

/** Conservative fallback when the descriptor can't be fetched. */
const FALLBACK: AuthConfigDescriptor = {
  realm: 'unknown',
  productName: '',
  methods: ['passkey', 'magic-link'],
};

/** Resolve the policy: a descriptor that names none (an app's inline literal) is an allow-list. */
function modeOf(descriptor: AuthConfigDescriptor): NonNullable<AuthConfigDescriptor['signInMode']> {
  return descriptor.signInMode ?? 'allowlist';
}

function subtitleFor(descriptor: AuthConfigDescriptor): string {
  if (modeOf(descriptor) === 'invite-only')
    return `${descriptor.productName || 'This workspace'} is invitation-only. Enter the address your invitation was sent to.`;
  return 'This is a private dashboard — only its owner can sign in.';
}

/** Explicit config wins; else the fetched descriptor; else the fallback. `null`
 *  = still loading with no explicit config (render the spinner). */
function pickDescriptor(
  config: AuthConfigDescriptor | undefined,
  fetched: UseAuthConfigResult
): AuthConfigDescriptor | null {
  if (config) return config;
  if (fetched.data) return fetched.data;
  return fetched.loading ? null : FALLBACK;
}

function CardShell({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <Card className={className}>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function CheckEmailCard({ email, className }: { email: string; className?: string }) {
  return (
    <CardShell className={className}>
      <div className="py-2 text-center">
        <Mail className="mx-auto mb-3 h-8 w-8 text-primary-9" aria-hidden />
        <h1 className="mb-1 text-lg font-semibold text-neutral-12">Check your email</h1>
        <p className="text-sm text-neutral-11">
          A sign-in link is on its way to {email}. It expires in 15 minutes.
        </p>
      </div>
    </CardShell>
  );
}

function Divider() {
  return (
    <div className="my-4 flex items-center gap-3 text-xs text-neutral-11">
      <span className="h-px flex-1 bg-neutral-6" />
      or
      <span className="h-px flex-1 bg-neutral-6" />
    </div>
  );
}

function PasskeyButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      color="neutral"
      className="w-full"
      onClick={onClick}
      leftIcon={<Fingerprint className="h-4 w-4" aria-hidden />}
    >
      Use a passkey
    </Button>
  );
}

interface MagicLinkFormProps {
  email: string;
  sending: boolean;
  onEmail: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

function MagicLinkForm(props: MagicLinkFormProps) {
  return (
    <form onSubmit={props.onSubmit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-12">
        Email
        <Input
          type="email"
          required
          autoComplete="email webauthn"
          value={props.email}
          onChange={(e) => props.onEmail(e.target.value)}
          placeholder="you@example.com"
        />
      </label>
      <Button
        type="submit"
        variant="solid"
        color="accent"
        loading={props.sending}
        leftIcon={<Mail className="h-4 w-4" aria-hidden />}
      >
        Email me a sign-in link
      </Button>
    </form>
  );
}

export function SignIn({
  auth,
  config,
  callbackURL = '/',
  title,
  subtitle,
  error,
  onSignedIn,
  onMagicLinkSent,
  className,
}: SignInProps) {
  const fetched = useAuthConfig();
  const descriptor = pickDescriptor(config, fetched);

  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const showPasskey = !!descriptor?.methods.includes('passkey');

  // Conditional-UI passkey autofill: offer passkeys in the email field when the
  // browser supports it. No-op in tests / unsupported browsers (happy-dom has no
  // PublicKeyCredential), so it never fires an unexpected ceremony.
  useEffect(() => {
    if (!showPasskey) return;
    let aborted = false;
    const pkc = (
      globalThis as {
        PublicKeyCredential?: { isConditionalMediationAvailable?: () => Promise<boolean> };
      }
    ).PublicKeyCredential;
    void pkc?.isConditionalMediationAvailable?.().then((available) => {
      if (available && !aborted) void auth.signIn.passkey({ autoFill: true });
    });
    return () => {
      aborted = true;
    };
  }, [auth, showPasskey]);

  async function submitMagicLink(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    setStatus({ kind: 'sending' });
    const { error: sendError } = await auth.signIn.magicLink({ email: trimmed, callbackURL });
    if (sendError) {
      setStatus({
        kind: 'error',
        // Invite-only deliberately returns success for an unknown address (the
        // server drops the send) so membership is not observable — a failure
        // here is therefore a real transport error, never "you're not invited".
        message:
          descriptor && modeOf(descriptor) === 'allowlist'
            ? 'Sign-in is not available for this address.'
            : 'Could not send the sign-in link. Please try again.',
      });
      return;
    }
    setStatus({ kind: 'sent' });
    onMagicLinkSent?.(trimmed);
  }

  async function signInWithPasskey() {
    setStatus({ kind: 'idle' });
    try {
      const result = await auth.signIn.passkey();
      if (result?.error) {
        setStatus({ kind: 'error', message: 'Passkey sign-in failed. Try the magic link.' });
        return;
      }
      onSignedIn?.();
    } catch (err) {
      const cancelled = err instanceof Error && err.name === 'NotAllowedError';
      setStatus({
        kind: 'error',
        message: cancelled ? 'Passkey prompt was cancelled.' : 'Passkey sign-in failed.',
      });
    }
  }

  if (!descriptor) {
    return (
      <CardShell className={className}>
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      </CardShell>
    );
  }
  if (status.kind === 'sent') {
    return <CheckEmailCard email={email.trim()} className={className} />;
  }

  const displayError = error ?? (status.kind === 'error' ? status.message : null);

  return (
    <CardShell className={className}>
      <h1 className="mb-1 text-lg font-semibold text-neutral-12">{title ?? 'Sign in'}</h1>
      <p className="mb-5 text-sm text-neutral-11">{subtitle ?? subtitleFor(descriptor)}</p>

      <MagicLinkForm
        email={email}
        sending={status.kind === 'sending'}
        onEmail={setEmail}
        onSubmit={(e) => void submitMagicLink(e)}
      />
      {showPasskey && (
        <>
          <Divider />
          <PasskeyButton onClick={() => void signInWithPasskey()} />
        </>
      )}

      {displayError && (
        <Alert variant="error" className="mt-4">
          {displayError}
        </Alert>
      )}
    </CardShell>
  );
}
