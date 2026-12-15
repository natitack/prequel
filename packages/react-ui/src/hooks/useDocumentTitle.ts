import { useEffect } from 'react';

/**
 * Sets the tab's title to `title · appName`, so a row of tabs and a history
 * list can be told apart. A `null` title leaves the app's name alone; with
 * neither, the title is not touched.
 */
export function useDocumentTitle(title: string | null, appName?: string): void {
  useEffect(() => {
    const parts = [title, appName].filter((part) => part !== null && part !== undefined);
    if (parts.length > 0) document.title = parts.join(' · ');
  }, [title, appName]);
}
