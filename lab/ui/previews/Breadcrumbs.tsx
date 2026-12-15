import { useState } from 'react';
import { Breadcrumbs } from '@workers/react-ui';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'column' };

const SHORT = [
  { id: 'root', label: 'Files' },
  { id: 'kawaii', label: 'kawaii' },
  { id: 'png', label: 'png' },
];

const DEEP = [
  { id: 'root', label: 'Files' },
  { id: 'renders', label: 'renders' },
  { id: '2026', label: '2026' },
  { id: '11', label: '11' },
  { id: 'morning', label: 'morning' },
  { id: 'takes', label: 'takes' },
];

/** Each step above the last is a button, and the last says where this is. */
export function Default() {
  const [picked, setPicked] = useState('none');
  return (
    <div className="flex w-full flex-col gap-2">
      <Breadcrumbs items={SHORT} onSelect={setPicked} />
      <p className="text-xs text-neutral-11">Picked: {picked}</p>
    </div>
  );
}

/** Past three, the middle folds into a menu, so a narrow screen keeps the top and the place. */
export function Deep() {
  return <Breadcrumbs items={DEEP} onSelect={() => undefined} />;
}
