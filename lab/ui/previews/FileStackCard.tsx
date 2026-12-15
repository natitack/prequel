import { useState } from 'react';
import { DisclosureCard } from '@workers/react-ui';
import { FileStackCard } from '@workers/react-ui/files';
import { NOW, pictureOf, type LabFile } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

const at = (path: string): LabFile => ({
  path,
  size: 96_000,
  modTime: new Date(NOW).toISOString(),
  zone: 'captures',
});

/** A long edit's every step, shown as it went. */
const STEPS = Array.from({ length: 14 }, (_, index) => at(`captures/step-${index + 1}.png`));

/** Fourteen pictures folded as a reply's steps are: faces newest first, then the count. */
export function Closed() {
  return (
    <div className="flex w-full max-w-3xl flex-col gap-1.5">
      <DisclosureCard label="Ran JavaScript 14 times" preview='image.show(["out/step.png"]);'>
        <p className="pb-2 text-sm">Steps</p>
      </DisclosureCard>
      <FileStackCard
        files={STEPS}
        summary="14 pictures"
        preview="14 pictures · step-14.png"
        label="Files from this reply"
        thumbnailOf={pictureOf}
        onOpen={() => undefined}
      />
    </div>
  );
}

/** Open, the list: a dozen rows, then the rest on asking. */
export function Open() {
  const [, setOpened] = useState<LabFile | null>(null);
  return (
    <div className="w-full max-w-3xl">
      <FileStackCard
        files={STEPS}
        summary="14 pictures"
        label="Files from this reply"
        thumbnailOf={pictureOf}
        onOpen={setOpened}
        defaultOpen
      />
    </div>
  );
}
