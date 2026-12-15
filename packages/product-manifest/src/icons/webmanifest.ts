/**
 * Renders a product's `manifest.webmanifest`. There is no service worker, so no install prompt:
 * a worker in front of auth-gated HTML would serve signed-out shells to signed-in users.
 */
import { ICON_ASSETS } from './assets.js';

export interface WebmanifestInput {
  name: string;
  shortName: string;
  description: string;
  themeColor: string;
  backgroundColor: string;
  /** `device` leaves both colours out, so the system bars follow the device's dark mode. */
  systemBars?: 'manifest' | 'device';
}

export function renderWebmanifest({
  name,
  shortName,
  description,
  themeColor,
  backgroundColor,
  systemBars = 'manifest',
}: WebmanifestInput): string {
  if (shortName.length > 12) {
    throw new Error(
      `renderWebmanifest: short_name "${shortName}" is ${shortName.length} chars; Android ` +
        'ellipsizes launcher labels around 12.'
    );
  }

  const manifest = {
    /** Stated: Chrome derives `id` from `start_url`, so a query string would reinstall the app. */
    id: '/',
    name,
    short_name: shortName,
    description,
    lang: 'en',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    // Not the brand hex: the splash draws `icon-512.png` on it, and the tile would vanish.
    ...(systemBars === 'manifest' && { background_color: backgroundColor }),
    ...(systemBars === 'manifest' && { theme_color: themeColor }),
    icons: ICON_ASSETS.filter((a) => a.manifestPurpose !== undefined).map((a) => ({
      src: a.path,
      sizes: `${a.size}x${a.size}`,
      type: 'image/png',
      purpose: a.manifestPurpose,
    })),
  };

  return `${JSON.stringify(manifest, null, 2)}\n`;
}
