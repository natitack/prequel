import { useState } from 'react';
import { FileToolbar, type FileSort, type FileView } from '@workers/react-ui/files';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single' };

/** What is listed, then how it is ordered and drawn. */
export function Default() {
  const [sort, setSort] = useState<FileSort>('newest');
  const [view, setView] = useState<FileView>('grid');
  return (
    <div className="w-full max-w-sm">
      <FileToolbar
        summary="66 files • 32.1 MB"
        sort={sort}
        onSortChange={setSort}
        view={view}
        onViewChange={setView}
      />
    </div>
  );
}
