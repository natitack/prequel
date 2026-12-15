/**
 * PasskeyManager — reusable passkey management (list / add / rename / delete)
 * for any product's settings page.
 *
 * One implementation for every product. Driven by an explicit `auth` client +
 * `isAuthenticated` prop (no React context), so it works with whatever session
 * source an app has — typically `authClient.useSession()`.
 */

import { useState, useEffect, useCallback, useId, useRef } from 'react';
import { Key, Plus, Trash2, Pencil, ShieldCheck } from 'lucide-react';
import {
  Button,
  ConfirmButton,
  Input,
  Alert,
  Card,
  CardHeader,
  CardContent,
  Spinner,
} from '@workers/react-ui';
import type { PasskeyClient, PasskeyRecord } from './types.js';

export interface PasskeyManagerProps {
  /** Better Auth client (apps pass their raw `authClient`). */
  auth: PasskeyClient;
  /**
   * Whether a user is signed in. Callers wire this from their own session
   * source, e.g. `!!useSession().data`.
   */
  isAuthenticated: boolean;
  /** Fired after any successful add/rename/delete (e.g. to refetch /auth/me). */
  onChange?: () => void;
  /** Heading text; defaults to "Security". */
  title?: string;
  /** The heading's level in the page's outline; defaults to 3. */
  headingLevel?: 2 | 3 | 4;
  className?: string;
}

/** The keys of `data-passkey-focus`, which marks what focus can be moved to. */
const ADD_KEY = 'add';
const renameKey = (id: string) => `rename:${id}`;
const deleteKey = (id: string) => `delete:${id}`;
const fieldKey = (id: string) => `field:${id}`;

/** The card's own subhead, which a card titled the same does not repeat. */
const SUBHEAD = 'Passkeys';

const ONLY_PASSKEY_REASON = 'You cannot delete your only passkey. Add another one first.';

function addedDate(pk: PasskeyRecord): Date | null {
  const date = new Date(pk.createdAt);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** What a control calls the passkey: its name, or its date when it has none. */
function spokenName(pk: PasskeyRecord): string {
  if (pk.name) return pk.name;
  const date = addedDate(pk);
  return date ? `unnamed passkey added ${date.toLocaleDateString()}` : 'unnamed passkey';
}

interface PasskeyRowProps {
  passkey: PasskeyRecord;
  isEditing: boolean;
  editingName: string;
  isSaving: boolean;
  isDeleting: boolean;
  /** Set when this is the only passkey: the id of the text that says why it stays. */
  deleteBlockedBy?: string;
  onEditingName: (name: string) => void;
  onStartRename: () => void;
  onCancelRename: () => void;
  onSave: () => void;
  onDelete: () => void;
}

function PasskeyRow(props: PasskeyRowProps) {
  const { passkey: pk, isSaving } = props;
  const spoken = spokenName(pk);
  const date = addedDate(pk);

  return (
    // Below `sm` the row stacks: the name and date above, the actions beneath.
    <li className="flex flex-col! gap-3 rounded-surface border border-border-structural bg-surface-chrome p-3! sm:flex-row! sm:items-center sm:justify-between">
      {props.isEditing ? (
        <div className="flex w-full flex-col! gap-2 sm:flex-row! sm:items-center">
          <Input
            type="text"
            aria-label={`New name for ${spoken}`}
            value={props.editingName}
            onChange={(e) => props.onEditingName(e.target.value)}
            // `readOnly`, not `disabled`: a disabled field drops keyboard focus.
            readOnly={isSaving}
            enterKeyHint="done"
            className="min-w-0 sm:flex-1"
            onKeyDown={(e) => {
              if (isSaving) return;
              if (e.key === 'Enter') props.onSave();
              if (e.key === 'Escape') props.onCancelRename();
            }}
            data-passkey-focus={fieldKey(pk.id)}
          />
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" onClick={props.onSave} loading={isSaving}>
              Save
            </Button>
            <Button
              size="sm"
              variant="outline"
              color="neutral"
              onClick={props.onCancelRename}
              disabled={isSaving}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex min-w-0 items-start gap-3">
            <Key className="mt-0.5 h-4 w-4 shrink-0 text-neutral-11" aria-hidden />
            <div className="min-w-0">
              <p className="break-words text-sm font-medium text-neutral-12">
                {pk.name || 'Unnamed passkey'}
              </p>
              {date && (
                <p className="text-sm tabular-nums text-neutral-11">
                  Added <time dateTime={date.toISOString()}>{date.toLocaleDateString()}</time>
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              color="neutral"
              leftIcon={Pencil}
              aria-label={`Rename ${spoken}`}
              onClick={props.onStartRename}
              data-passkey-focus={renameKey(pk.id)}
            >
              Rename
            </Button>
            <ConfirmButton
              title={`Delete ${spoken}?`}
              description="You can no longer sign in with it. This cannot be undone."
              confirmLabel="Delete passkey"
              confirmColor="danger"
              onConfirm={props.onDelete}
            >
              <Button
                size="sm"
                variant="outline"
                color="danger"
                leftIcon={Trash2}
                aria-label={`Delete ${spoken}`}
                aria-describedby={props.deleteBlockedBy}
                disabled={props.deleteBlockedBy !== undefined}
                loading={props.isDeleting}
                data-passkey-focus={deleteKey(pk.id)}
              >
                Delete
              </Button>
            </ConfirmButton>
          </div>
        </>
      )}
    </li>
  );
}

export function PasskeyManager({
  auth,
  isAuthenticated,
  onChange,
  title = 'Security',
  headingLevel = 3,
  className,
}: PasskeyManagerProps) {
  const Heading = `h${headingLevel}` as const;
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [newPasskeyName, setNewPasskeyName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const onlyPasskeyReasonId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);

  // Runs after every render: the target of a focus request often does not
  // exist, or is still disabled, until a later render than the one that asked.
  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    const targets = rootRef.current?.querySelectorAll<HTMLElement>('[data-passkey-focus]') ?? [];
    const target = [...targets].find((el) => el.dataset.passkeyFocus === key);
    if (!target || target.matches(':disabled')) return;
    target.focus();
    pendingFocus.current = null;
  });

  // Only the first load shows the spinner. A refetch keeps the rows mounted, so
  // the control that holds focus survives it.
  const fetchPasskeys = useCallback(async () => {
    if (!isAuthenticated) return;
    setError(null);
    try {
      const result = await auth.passkey.listUserPasskeys();
      if (result.error) {
        setError('Failed to load passkeys');
        setLoadFailed(true);
      } else {
        setLoadFailed(false);
        // Only ever store an array: a malformed `{}` response must not make
        // `passkeys.map` throw and take the page down.
        if (Array.isArray(result.data)) setPasskeys(result.data);
      }
    } catch {
      setError('Failed to load passkeys');
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  }, [auth, isAuthenticated]);

  useEffect(() => {
    void fetchPasskeys();
  }, [fetchPasskeys]);

  const handleAdd = async () => {
    setIsAdding(true);
    setError(null);
    setAnnouncement('');
    try {
      const result = await auth.passkey.addPasskey({ name: newPasskeyName || undefined });
      if (result?.error) {
        setError('Failed to register passkey');
      } else {
        setNewPasskeyName('');
        onChange?.();
        await fetchPasskeys();
        setAnnouncement('Passkey added.');
      }
    } catch {
      setError('Failed to register passkey');
    } finally {
      // The button was disabled while busy, which can drop focus.
      pendingFocus.current = ADD_KEY;
      setIsAdding(false);
    }
  };

  const startRename = (pk: PasskeyRecord) => {
    setEditingId(pk.id);
    setEditingName(pk.name || '');
    pendingFocus.current = fieldKey(pk.id);
  };

  const cancelRename = (id: string) => {
    setEditingId(null);
    pendingFocus.current = renameKey(id);
  };

  const handleRename = async (id: string) => {
    setError(null);
    setAnnouncement('');
    setSavingId(id);
    let failed: boolean;
    try {
      const result = await auth.passkey.updatePasskey({ id, name: editingName });
      failed = Boolean(result.error);
    } catch {
      failed = true;
    }
    setSavingId(null);
    if (failed) {
      setError('Failed to rename passkey');
      pendingFocus.current = fieldKey(id);
      return;
    }
    setEditingId(null);
    pendingFocus.current = renameKey(id);
    onChange?.();
    await fetchPasskeys();
    setAnnouncement(editingName ? `Passkey renamed to ${editingName}.` : 'Passkey name removed.');
  };

  const handleDelete = async (pk: PasskeyRecord) => {
    if (passkeys.length <= 1) {
      setError(ONLY_PASSKEY_REASON);
      return;
    }
    setError(null);
    setAnnouncement('');
    setDeletingId(pk.id);
    let failed: boolean;
    try {
      const result = await auth.passkey.deletePasskey({ id: pk.id });
      failed = Boolean(result.error);
    } catch {
      failed = true;
    }
    setDeletingId(null);
    if (failed) {
      setError('Failed to delete passkey');
      pendingFocus.current = deleteKey(pk.id);
      return;
    }
    // The row is about to go, and its button holds focus: move to the one
    // control that is always there.
    pendingFocus.current = ADD_KEY;
    onChange?.();
    await fetchPasskeys();
    setAnnouncement(`Passkey ${spokenName(pk)} deleted.`);
  };

  if (!isAuthenticated) {
    return <Alert variant="info">Sign in to manage your security settings.</Alert>;
  }

  const isOnlyPasskey = passkeys.length === 1;

  const list = () => {
    if (isLoading) {
      return (
        <div role="status" className="flex items-center gap-2 py-4 text-sm text-neutral-11">
          <Spinner size="sm" />
          Loading passkeys...
        </div>
      );
    }
    if (loadFailed && passkeys.length === 0) {
      return (
        <Button size="sm" variant="outline" color="neutral" onClick={() => void fetchPasskeys()}>
          Try again
        </Button>
      );
    }
    if (passkeys.length === 0) {
      return (
        <div
          role="status"
          className="flex flex-col items-center gap-3 rounded-surface border border-dashed border-border-structural bg-surface-chrome px-3 py-6"
        >
          <div className="rounded-control bg-surface-control p-3">
            <Key className="h-5 w-5 text-neutral-11" aria-hidden />
          </div>
          <div className="text-center">
            <p className="text-sm font-medium text-neutral-12">No passkeys registered</p>
            <p className="mt-0.5 text-sm text-neutral-11">Add one below for secure sign-in</p>
          </div>
        </div>
      );
    }
    return (
      <>
        <ul className="m-0 list-none space-y-2 p-0">
          {passkeys.map((pk) => (
            <PasskeyRow
              key={pk.id}
              passkey={pk}
              isEditing={editingId === pk.id}
              editingName={editingName}
              isSaving={savingId === pk.id}
              isDeleting={deletingId === pk.id}
              deleteBlockedBy={isOnlyPasskey ? onlyPasskeyReasonId : undefined}
              onEditingName={setEditingName}
              onStartRename={() => startRename(pk)}
              onCancelRename={() => cancelRename(pk.id)}
              onSave={() => void handleRename(pk.id)}
              onDelete={() => void handleDelete(pk)}
            />
          ))}
        </ul>
        {isOnlyPasskey && (
          <p id={onlyPasskeyReasonId} className="text-sm text-neutral-11">
            {ONLY_PASSKEY_REASON}
          </p>
        )}
      </>
    );
  };

  return (
    <Card variant="subtle" className={className}>
      <CardHeader icon={ShieldCheck}>
        <Heading className="text-lg font-semibold text-neutral-12">{title}</Heading>
      </CardHeader>
      <CardContent>
        <div ref={rootRef} className="space-y-4">
          <div className="flex flex-col! gap-x-3 gap-y-0.5 sm:flex-row! sm:items-baseline sm:justify-between">
            {title !== SUBHEAD && (
              <span className="text-sm font-medium text-neutral-12">{SUBHEAD}</span>
            )}
            <span className="text-sm text-neutral-11">Biometric or security key sign-in</span>
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          {/* Mounted throughout, so a screen reader hears each result as it lands. */}
          <p role="status" aria-live="polite" className="sr-only">
            {announcement}
          </p>

          {list()}

          <div className="pt-4 border-t border-border-structural">
            <label
              htmlFor="new-passkey-name"
              className="mb-2 block text-sm font-medium text-neutral-12"
            >
              Register a new passkey
            </label>
            <div className="flex flex-col! sm:flex-row! items-stretch sm:items-center gap-2">
              <div className="flex-1">
                <Input
                  id="new-passkey-name"
                  type="text"
                  value={newPasskeyName}
                  onChange={(e) => setNewPasskeyName(e.target.value)}
                  placeholder="Name (e.g., MacBook Pro)"
                  disabled={isAdding}
                />
              </div>
              <Button
                className="w-full sm:w-auto"
                onClick={() => void handleAdd()}
                loading={isAdding}
                leftIcon={Plus}
                data-passkey-focus={ADD_KEY}
              >
                Add passkey
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
