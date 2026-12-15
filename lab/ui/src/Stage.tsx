import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader } from '@workers/react-ui';
import { loadPreview, type LoadedPreview, type Story } from './registry';

/** The subject renderer, shared by the lab shell and the bare `preview.html` stage. */

interface StageProps {
  component: string;
  /** Show only this story. `null` means "whatever the layout says". */
  story?: string | null;
  /** Bare mode: no cards, no captions — just the subject. Used by shots.mjs. */
  bare?: boolean;
  onStoriesLoaded?: (preview: LoadedPreview) => void;
}

function StoryCard({ story }: { story: Story }) {
  const { Component } = story;
  return (
    <Card>
      <CardHeader>
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-neutral-12">{story.name}</h3>
          {story.doc ? <p className="mt-1 text-sm text-neutral-11">{story.doc}</p> : null}
        </div>
      </CardHeader>
      <CardContent>
        {/* The subject is judged on the page ground, the colour it will sit on in an app. */}
        <div className="rounded-surface bg-surface-page p-6">
          <Component />
        </div>
      </CardContent>
    </Card>
  );
}

export function Stage({ component, story = null, bare = false, onStoriesLoaded }: StageProps) {
  const [preview, setPreview] = useState<LoadedPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setPreview(null);
    setError(null);
    loadPreview(component)
      .then((next) => {
        if (!live) return;
        if (!next) {
          setError(`No preview named "${component}".`);
          return;
        }
        setPreview(next);
        onStoriesLoaded?.(next);
      })
      .catch((cause: unknown) => {
        if (live) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      live = false;
    };
    // `onStoriesLoaded` is left out of the deps: the shell passes a new closure each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [component]);

  // `data-lab-ready` marks a finished resolve, error included, so a bad `?c=` fails fast.
  if (error) {
    return (
      <div
        data-lab-ready=""
        data-lab-error=""
        className="rounded-surface border border-destructive-6 bg-destructive-2 p-6"
      >
        <p className="text-sm text-destructive-11">{error}</p>
      </div>
    );
  }
  if (!preview) return null;

  const { meta, stories } = preview;
  const layout = meta.layout ?? 'grid';
  const shown =
    story !== null
      ? stories.filter((s) => s.name === story)
      : layout === 'single'
        ? stories.slice(0, 1)
        : stories;

  // `data-lab-ready` is set only after the stories render, so waiting on it cannot pass early.
  // `data-lab-audit-skip` carries `meta.audit` to audit.mjs via the DOM: one reader of `meta`.
  const ready = {
    'data-lab-ready': '',
    ...(meta.audit ? { 'data-lab-audit-skip': JSON.stringify(meta.audit) } : {}),
  };

  if (bare) {
    return (
      <div {...ready} style={meta.minHeight ? { minHeight: meta.minHeight } : undefined}>
        {shown.map(({ name, Component }) => (
          <Component key={name} />
        ))}
      </div>
    );
  }

  return (
    <div
      {...ready}
      className={
        layout === 'grid' ? 'grid gap-6 md:grid-cols-2 2xl:grid-cols-3 items-start' : 'grid gap-6'
      }
      style={meta.minHeight ? { minHeight: meta.minHeight } : undefined}
    >
      {shown.map((s) => (
        <StoryCard key={s.name} story={s} />
      ))}
    </div>
  );
}
