/**
 * A large workspace, generated: the shape of a real one a run filled with pictures, scaled up, with
 * more folders and depth than it had. Names and sizes come from an index, so every render agrees,
 * and every time is fixed. Its pictures are drawn here, with no network.
 */

export interface LabFile {
  path: string;
  size: number;
  modTime: string;
  zone: 'uploads' | 'captures' | 'scratch';
}

/** Ages are told from this. */
export const NOW = Date.parse('2026-11-01T16:00:00Z');

const BURST = Date.parse('2026-11-01T14:56:00Z');

/** Many files in one second, as a run writes them, so order within a second falls to the path. */
const timeAt = (index: number) =>
  new Date(BURST - Math.floor(index / 3) * 1000).toISOString().replace(/\.\d+Z$/, 'Z');

const MOTIFS = [
  'clover-lucky',
  'starburst',
  'bubble-tea',
  'sleepy-cat',
  'cloud-puff',
  'strawberry',
  'moon-rabbit',
  'rainbow-arc',
  'cherry-pair',
  'sparkle-heart',
];

const motif = (index: number) =>
  `${String(index).padStart(3, '0')}-${MOTIFS[index % MOTIFS.length]}`;

const hexOf = (index: number) =>
  Array.from({ length: 8 }, (_, part) =>
    ((index + 1) * 2654435761 * (part + 1)).toString(16).padStart(8, '0').slice(-8)
  ).join('');

function folderOf(
  dir: string,
  count: number,
  ext: string | readonly string[],
  size: number,
  start = 0
): Omit<LabFile, 'modTime' | 'zone'>[] {
  return Array.from({ length: count }, (_, at) => {
    const index = start + at;
    const extension = typeof ext === 'string' ? ext : ext[at % ext.length];
    return {
      path: `${dir}/${motif(index)}.${extension}`,
      // A spread, so ordering by size says something.
      size: Math.round(size * (0.4 + ((index * 7) % 13) / 8)),
    };
  });
}

const FOLDERS = [
  ...folderOf('kawaii/png', 800, 'png', 19_000),
  ...folderOf('kawaii/effects', 180, 'svg', 520),
  ...folderOf('kawaii/stickers', 240, 'svg', 1_180),
  ...folderOf('kawaii/png/2x', 60, 'png', 64_000),
  ...folderOf('kawaii/png/drafts/round-1', 45, 'png', 11_000),
  ...folderOf('kawaii/png/drafts/round-2', 45, 'png', 12_000),
  ...Array.from({ length: 12 }, (_, batch) =>
    folderOf(
      `out/batch-${String(batch + 1).padStart(2, '0')}`,
      40,
      ['jpg', 'png'],
      490_000,
      batch * 40
    )
  ).flat(),
  ...folderOf('out/final/print', 24, 'jpg', 2_400_000),
  ...folderOf('out/final/web', 24, 'webp', 180_000),
  ...folderOf('docs/notes', 30, 'md', 3_200),
  ...folderOf('docs/briefs/2026/q4', 12, 'pdf', 640_000),
  ...folderOf('data/palettes', 36, 'json', 900),
  ...folderOf('data/exports', 18, 'csv', 48_000),
  ...folderOf('renders/2026/11/01/morning/takes', 90, 'png', 240_000),
  ...folderOf('renders/2026/11/01/evening/takes', 90, 'png', 240_000),
  ...folderOf('uploads', 12, ['jpg', 'pdf', 'png'], 3_900_000),
];

const CAPTURES = Array.from({ length: 480 }, (_, index) => ({
  path: `captures/${hexOf(index)}.webp`,
  size: 60_000 + (index % 40) * 3_000,
}));

const AWKWARD = [
  { path: 'kawaii/index.json', size: 41_000 },
  { path: 'kawaii/manifest.json', size: 30_500 },
  { path: 'kawaii/png/スケッチ-かわいい-猫.png', size: 22_000 },
  {
    path: 'out/final/a-very-long-file-name-that-no-tile-or-row-could-ever-hold-on-one-line-of-a-phone.png',
    size: 812_000,
  },
];

export const LARGE_WORKSPACE: readonly LabFile[] = [...AWKWARD, ...FOLDERS, ...CAPTURES].map(
  (file, index) => {
    const zone = file.path.split('/')[0];
    return {
      ...file,
      modTime: timeAt(index),
      zone: zone === 'uploads' || zone === 'captures' ? zone : 'scratch',
    };
  }
);

/** A handful, the size most workspaces are. */
export const SMALL_WORKSPACE: readonly LabFile[] = [
  { path: 'notes.md', size: 412, modTime: timeAt(1), zone: 'scratch' },
  { path: 'uploads/site survey.pdf', size: 1_240_000, modTime: timeAt(2), zone: 'uploads' },
  { path: 'out/k1.jpg', size: 664_956, modTime: timeAt(3), zone: 'scratch' },
  { path: 'out/k2.jpg', size: 701_002, modTime: timeAt(4), zone: 'scratch' },
  { path: 'state/list.json', size: 61, modTime: timeAt(5), zone: 'scratch' },
];

const PALETTE = ['#f5a6c8', '#a6d8f5', '#c8f5a6', '#f5e0a6', '#d2a6f5', '#a6f5e0', '#f5b8a6'];

const hash = (text: string) => [...text].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) | 0, 7);

const svgOf = (path: string, width: number, height: number) => {
  const seed = Math.abs(hash(path));
  const fill = PALETTE[seed % PALETTE.length];
  const dot = PALETTE[(seed + 3) % PALETTE.length];
  const r = 12 + (seed % 24);
  const cx = width / 2 + (seed % 30) - 15;
  const cy = height / 2 + (seed % 22) - 11;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${fill}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${dot}"/><circle cx="${cx - r / 3}" cy="${cy - r / 4}" r="${r / 7}" fill="#333"/><circle cx="${cx + r / 3}" cy="${cy - r / 4}" r="${r / 7}" fill="#333"/></svg>`;
};

const dataUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** A picture for a raster file, or nothing for what is not one. */
export function pictureOf(file: LabFile): string | undefined {
  if (!/\.(png|jpe?g|gif|webp)$/i.test(file.path)) return undefined;
  const wide = Math.abs(hash(file.path)) % 3 === 0;
  return dataUrl(svgOf(file.path, wide ? 160 : 120, 120));
}

/** An SVG file's own address. */
export function vectorOf(file: LabFile): string | undefined {
  return /\.svg$/i.test(file.path) ? dataUrl(svgOf(file.path, 120, 120)) : undefined;
}

export const FOLDER_LABELS: Readonly<Record<string, string>> = {
  uploads: 'Your uploads',
  captures: 'Saved pictures',
};

export const LAST_FOLDERS = ['uploads', 'captures'];
