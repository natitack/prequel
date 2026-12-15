import { useState } from 'react';
import Pencil from 'lucide-react/dist/esm/icons/pencil.mjs';
import { IconButton, InlineEdit } from '@workers/react-ui';

/** A list name renamed in place: Enter or blur saves, Escape keeps the old one. */
export function Default() {
  const [name, setName] = useState('Marathon taper plan');
  const [editing, setEditing] = useState(true);
  return (
    <div className="flex w-72 items-center gap-1 rounded-control bg-surface-control px-2 py-1">
      {editing ? (
        <InlineEdit
          value={name}
          label="Conversation name"
          maxLength={200}
          onCommit={(next) => {
            setName(next);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate px-1 text-sm text-neutral-12">{name}</span>
          <IconButton
            size="sm"
            variant="ghost"
            color="neutral"
            label="Rename"
            icon={Pencil}
            onClick={() => setEditing(true)}
          />
        </>
      )}
    </div>
  );
}

/** With Save and Cancel, for a heading on a touch screen; Save waits while a save is in flight. */
export function WithActions() {
  const [name, setName] = useState('Riverside loop');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(true);
  if (!editing) {
    return (
      <button
        type="button"
        className="text-heading text-neutral-12"
        onClick={() => setEditing(true)}
      >
        {name}
      </button>
    );
  }
  return (
    <div className="w-80">
      <InlineEdit
        value={name}
        label="Route name"
        actions
        busy={busy}
        scale="md"
        onCommit={(next) => {
          setBusy(true);
          setTimeout(() => {
            setName(next);
            setBusy(false);
            setEditing(false);
          }, 800);
        }}
        onClose={() => setEditing(false)}
      />
    </div>
  );
}
