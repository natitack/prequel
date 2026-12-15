/** Structural client interfaces for the shared auth-ui components, so no context is needed. */

/** A sign-in method surfaced in the UI. No social providers today. */
export type AuthMethod = 'passkey' | 'magic-link' | 'email-otp';

/** The gateway's client-safe auth descriptor, which `<SignIn>` reads to choose methods and copy. */
export interface AuthConfigDescriptor {
  realm: string;
  productName: string;
  methods: AuthMethod[];
  /** Optional: three apps build this inline to skip a login flash. Absent means `allowlist`. */
  signInMode?: 'allowlist' | 'invite-only';
}

export interface SignInClient {
  signIn: {
    passkey: (opts?: { autoFill?: boolean }) => Promise<{ error?: unknown } | undefined>;
    magicLink: (opts: {
      email: string;
      name?: string;
      callbackURL?: string;
    }) => Promise<{ error?: unknown }>;
  };
}

export interface SignOutClient {
  signOut: () => Promise<{ error?: unknown } | undefined>;
}

export interface PasskeyRecord {
  id: string;
  name?: string | null;
  createdAt: string | Date;
}

export interface PasskeyClient {
  passkey: {
    listUserPasskeys: () => Promise<{ data?: PasskeyRecord[] | null; error?: unknown }>;
    addPasskey: (opts?: { name?: string }) => Promise<{ error?: unknown } | undefined>;
    updatePasskey: (opts: { id: string; name: string }) => Promise<{ error?: unknown }>;
    deletePasskey: (opts: { id: string }) => Promise<{ error?: unknown }>;
  };
}
