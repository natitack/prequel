import { useState } from 'react';
import { Button, Lightbox, TextLink } from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
};

const CHART =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 60'%3E%3Crect width='120' height='60' fill='%23dbeafe'/%3E%3Cpath d='M0 50 30 30 60 38 90 12 120 20' fill='none' stroke='%232563eb' stroke-width='3'/%3E%3C/svg%3E";

const STEPS = ['grid', 'k1', 'k2', 'final'];

/** A gallery: the window steps through a reply's pictures, saying where it is. */
export function Gallery() {
  const [at, setAt] = useState<number | null>(1);
  return (
    <>
      <Button onClick={() => setAt(0)}>Open</Button>
      {at !== null && (
        <Lightbox
          open
          onOpenChange={(open) => !open && setAt(null)}
          title={STEPS[at] ?? ''}
          src={CHART}
          position={`${at + 1} of ${STEPS.length}`}
          onPrevious={at > 0 ? () => setAt(at - 1) : undefined}
          onNext={at < STEPS.length - 1 ? () => setAt(at + 1) : undefined}
          actions={<TextLink href={CHART}>Open the file</TextLink>}
        />
      )}
    </>
  );
}

/** A picture opened in a window, with what can be done with it underneath. */
export function Picture() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <Lightbox
        open={open}
        onOpenChange={setOpen}
        title="out/charts/2026/rainfall-by-month.png"
        src={CHART}
        actions={<TextLink href={CHART}>Open the file</TextLink>}
      />
    </>
  );
}

/** Children replace the picture, for a file that is not one. */
export function Text() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <Lightbox open={open} onOpenChange={setOpen} title="state/list.json">
        <pre className="max-h-80 overflow-auto rounded-control bg-surface-control p-3 font-mono text-xs">
          {'{ "done": 3, "left": 9 }'}
        </pre>
      </Lightbox>
    </>
  );
}
