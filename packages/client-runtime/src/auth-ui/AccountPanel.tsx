/**
 * AccountPanel: who is signed in, and the way out, as a settings panel.
 */

import { SettingsPanel } from '@workers/react-ui/settings';
import { SignOutButton } from './SignOutButton.js';
import type { SignOutClient } from './types.js';

export interface AccountPanelProps {
  auth: SignOutClient;
  email?: string | null;
  /** Fired once the session has ended; not when the call fails. */
  onSignedOut?: () => void;
  className?: string;
}

export function AccountPanel({ auth, email, onSignedOut, className }: AccountPanelProps) {
  return (
    <SettingsPanel divided={false} className={className}>
      {/* Stacked at every width: an address does not wrap, so beside the
          button it would squeeze or overflow on a phone. */}
      <div className="flex flex-col items-start gap-3">
        {email && (
          <p className="max-w-full text-sm text-neutral-11">
            Signed in as <span className="break-all font-medium text-neutral-12">{email}</span>
          </p>
        )}
        <SignOutButton auth={auth} onSignedOut={onSignedOut} size="sm" />
      </div>
    </SettingsPanel>
  );
}
