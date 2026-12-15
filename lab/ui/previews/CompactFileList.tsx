import { ArrowRight, FilePlus, Pencil, Trash2, type LucideIcon } from 'lucide-react';
import { Button } from '@workers/react-ui';
import { CompactFileList } from '@workers/react-ui/files';
import { NOW, pictureOf, type LabFile } from '../fixtures/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

const at = (path: string, size = 120_000): LabFile => ({
  path,
  size,
  modTime: new Date(NOW).toISOString(),
  zone: path.startsWith('captures/') ? 'captures' : 'scratch',
});

/** A reply that edited a picture and showed each step, named by the captions it gave them. */
const CAPTIONS = new Map([
  ['captures/3f9a.png', 'grid'],
  ['captures/77c1.png', 'k1'],
  ['captures/a0d2.png', 'k2'],
  ['captures/c4e8.png', 'final'],
]);
const shown = [...CAPTIONS.keys()].map((path) => at(path));

/** Pictures are files too: a picture-only reply is a short list of them. */
export function Pictures() {
  return (
    <div className="w-full max-w-xl">
      <CompactFileList
        files={shown}
        label="Files from this reply"
        thumbnailOf={pictureOf}
        nameOf={(file) => CAPTIONS.get(file.path) ?? file.path}
        onOpen={() => undefined}
      />
    </div>
  );
}

type Touch = { file: LabFile; action: 'created' | 'edited' | 'moved' | 'deleted'; from?: string };

const TOUCHED: readonly Touch[] = [
  { file: at('out/final.png', 811_000), action: 'created' },
  { file: at('report.md', 4_200), action: 'created' },
  { file: at('data/readings.csv', 18_400), action: 'edited' },
  { file: at('out/archive/k1.png', 664_956), action: 'moved', from: 'out/k1.png' },
  { file: at('scratch/tmp.json', 0), action: 'deleted' },
  { file: at('out/k2.png', 701_002), action: 'edited' },
];

const BADGES: Record<Touch['action'], LucideIcon> = {
  created: FilePlus,
  edited: Pencil,
  moved: ArrowRight,
  deleted: Trash2,
};

const folder = (path: string) =>
  path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : 'top';

function metaOf(touch: Touch) {
  if (touch.action === 'deleted') return 'Deleted';
  if (touch.action === 'moved') return `Moved from ${touch.from ?? ''}`;
  return `${touch.action === 'created' ? 'New' : 'Edited'} · ${folder(touch.file.path)}`;
}

/** What a reply made, changed, moved and deleted, with the files it only read folded at the end. */
export function Mixed() {
  const touchOf = (file: LabFile) => TOUCHED.find((touch) => touch.file === file);
  return (
    <div className="w-full max-w-xl">
      <CompactFileList
        files={TOUCHED.map((touch) => touch.file)}
        label="Files from this reply"
        limit={6}
        thumbnailOf={pictureOf}
        metaOf={(file) => {
          const touch = touchOf(file);
          return touch && metaOf(touch);
        }}
        badgeOf={(file) => BADGES[touchOf(file)?.action ?? 'created']}
        toneOf={(file) => (touchOf(file)?.action === 'deleted' ? 'gone' : undefined)}
        onOpen={() => undefined}
        footer={
          <Button size="sm" variant="ghost" color="neutral" className="self-start">
            Read 4 files
          </Button>
        }
      />
    </div>
  );
}

/** Thirty files: four rows, and the rest on asking. */
export function Long() {
  const many = Array.from({ length: 30 }, (_, index) =>
    at(`out/batch/${String(index).padStart(3, '0')}-sticker.png`)
  );
  return (
    <div className="w-full max-w-xl">
      <CompactFileList
        files={many}
        label="Files from this reply"
        thumbnailOf={pictureOf}
        metaOf={() => 'New · out/batch'}
        badgeOf={() => FilePlus}
        onOpen={() => undefined}
      />
    </div>
  );
}
