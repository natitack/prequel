import { EmptyState, QueryBody, SectionCard, type QueryLike } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column', primaryStory: 'Loaded' };

type Session = { id: string; name: string; minutes: number };

const SESSIONS: Session[] = [
  { id: 'a', name: 'Morning run', minutes: 42 },
  { id: 'b', name: 'Evening ride', minutes: 65 },
];

const noop = () => {};

// One section, four answers: the call site is the same in every story.
function Sessions({ query }: { query: QueryLike<Session[]> }) {
  return (
    <SectionCard title="Sessions" className="w-full max-w-md">
      <QueryBody query={query} empty={<EmptyState title="No sessions in this range" />}>
        {(sessions) => (
          <ul className="flex flex-col gap-2 text-sm text-neutral-12">
            {sessions.map((session) => (
              <li key={session.id} className="flex justify-between gap-4">
                <span>{session.name}</span>
                <span className="tabular-nums text-neutral-11">{session.minutes} min</span>
              </li>
            ))}
          </ul>
        )}
      </QueryBody>
    </SectionCard>
  );
}

/** Loaded: the render prop receives data that is defined. */
export function Loaded() {
  return <Sessions query={{ isPending: false, error: null, data: SESSIONS }} />;
}

/** In flight: nothing below the loading state is rendered, an empty state least of all. */
export function Loading() {
  return <Sessions query={{ isPending: true, error: null, data: undefined }} />;
}

/** Failed: the message, and a retry that calls the query's `refetch`. */
export function Failed() {
  return (
    <Sessions
      query={{
        isPending: false,
        isError: true,
        error: new Error('The request timed out.'),
        data: undefined,
        refetch: noop,
      }}
    />
  );
}

/** A status on the error picks the copy: a 403 is not painted as a failure. */
export function Forbidden() {
  return (
    <Sessions
      query={{
        isPending: false,
        isError: true,
        error: Object.assign(new Error('Forbidden'), { status: 403 }),
        data: undefined,
      }}
    />
  );
}

/** Answered with nothing: the `empty` node. */
export function Empty() {
  return <Sessions query={{ isPending: false, error: null, data: [] }} />;
}
