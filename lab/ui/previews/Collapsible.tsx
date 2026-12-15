import { Collapsible } from '@workers/react-ui';
import SlidersHorizontal from 'lucide-react/dist/esm/icons/sliders-horizontal.mjs';

// Compound: Collapsible root, Trigger and Content. `chevron` adds a chevron that turns when open;
// without it the trigger is text only, so the consumer supplies its own affordance.
// `defaultOpen` renders the open state in a screenshot.

/** The canonical use, shown open so the content is visible. */
export function Open() {
  return (
    <div className="max-w-md">
      <Collapsible defaultOpen>
        <Collapsible.Trigger chevron>How is training load calculated?</Collapsible.Trigger>
        <Collapsible.Content>
          <p className="mt-2 text-sm text-neutral-11">
            Load is the rolling sum of session duration weighted by heart-rate zone, so an hour in
            zone 4 counts for considerably more than an hour in zone 2.
          </p>
        </Collapsible.Content>
      </Collapsible>
    </div>
  );
}

/** The closed state — trigger only, content hidden. */
export function Closed() {
  return (
    <div className="max-w-md">
      <Collapsible>
        <Collapsible.Trigger chevron>Advanced export options</Collapsible.Trigger>
        <Collapsible.Content>
          <p className="mt-2 text-sm text-neutral-11">Hidden until the trigger is activated.</p>
        </Collapsible.Content>
      </Collapsible>
    </div>
  );
}

/** A realistic FAQ stack — the most common use, with rules between rows. */
export function Stack() {
  return (
    <div className="flex max-w-md flex-col gap-3">
      {[
        {
          q: 'Where does my activity data come from?',
          a: 'Synced from your connected provider every 15 minutes.',
          open: true,
        },
        {
          q: 'Can I delete a single session?',
          a: "Yes — from the activity's detail page.",
          open: false,
        },
        { q: 'How long are reports kept?', a: 'Indefinitely, until you delete them.', open: false },
      ].map((row) => (
        <div key={row.q} className="border-b border-border-structural pb-3">
          <Collapsible defaultOpen={row.open}>
            <Collapsible.Trigger chevron>{row.q}</Collapsible.Trigger>
            <Collapsible.Content>
              <p className="mt-2 text-sm text-neutral-11">{row.a}</p>
            </Collapsible.Content>
          </Collapsible>
        </div>
      ))}
    </div>
  );
}

/** Disabled: the trigger does not respond and is dimmed by the DS. */
export function Disabled() {
  return (
    <div className="max-w-md">
      <Collapsible disabled>
        <Collapsible.Trigger chevron>Locked while the report generates</Collapsible.Trigger>
        <Collapsible.Content>
          <p className="mt-2 text-sm text-neutral-11">Unreachable in this state.</p>
        </Collapsible.Content>
      </Collapsible>
    </div>
  );
}

/** No chevron: a trigger that brings its own affordance, here an icon and a count. */
export function OwnAffordance() {
  return (
    <div className="max-w-md">
      <Collapsible>
        <Collapsible.Trigger>
          <SlidersHorizontal size={16} className="shrink-0" aria-hidden />
          Filters · 2
        </Collapsible.Trigger>
        <Collapsible.Content>
          <p className="mt-2 text-sm text-neutral-11">Category and date range.</p>
        </Collapsible.Content>
      </Collapsible>
    </div>
  );
}
