/**
 * SignOutButton: the one sign-out control, shown on an account page and never in an app bar,
 * where one tap from every screen signs people out by accident.
 */

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button, type ButtonSize } from '@workers/react-ui';
import type { SignOutClient } from './types.js';

export interface SignOutButtonProps {
  auth: SignOutClient;
  /** Fired once the session has ended; not when the call fails. */
  onSignedOut?: () => void;
  size?: ButtonSize;
  className?: string;
}

export function SignOutButton({ auth, onSignedOut, size = 'md', className }: SignOutButtonProps) {
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    let failed: boolean;
    try {
      const result = await auth.signOut();
      failed = Boolean(result?.error);
    } catch {
      failed = true;
    }
    // The session ending usually unmounts this button; a failure leaves it usable.
    setIsSigningOut(false);
    if (!failed) onSignedOut?.();
  };

  return (
    <Button
      variant="outline"
      color="neutral"
      size={size}
      className={className}
      leftIcon={LogOut}
      loading={isSigningOut}
      onClick={() => void handleSignOut()}
    >
      Sign out
    </Button>
  );
}
