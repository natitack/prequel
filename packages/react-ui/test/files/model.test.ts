import { describe, expect, it } from 'vitest';
import { Box } from 'lucide-react';
import {
  fileExtension,
  fileKind,
  fileName,
  folderOf,
  formatFileAge,
  formatFileDate,
  formatFileSize,
  indexFiles,
  recentFiles,
  searchFiles,
  sortFiles,
  fileIcon,
  foldersAbove,
  treeRows,
  type FileItem,
} from '../../src/files';

const file = (path: string, size = 1, modTime = '2026-11-01T10:00:00Z'): FileItem => ({
  path,
  size,
  modTime,
});

describe('a path', () => {
  it('has a name and a folder, the root being empty', () => {
    expect(fileName('a/b/c.png')).toBe('c.png');
    expect(fileName('c.png')).toBe('c.png');
    expect(folderOf('a/b/c.png')).toBe('a/b');
    expect(folderOf('c.png')).toBe('');
  });

  it('has an extension in lower case, and a dotfile has none', () => {
    expect(fileExtension('a/PHOTO.JPG')).toBe('jpg');
    expect(fileExtension('.env')).toBe('');
    expect(fileExtension('Makefile')).toBe('');
  });

  it('reads as a kind by its name', () => {
    expect(fileKind('a.WEBP')).toBe('picture');
    expect(fileKind('a.svg')).toBe('vector');
    expect(fileKind('a.pdf')).toBe('document');
    expect(fileKind('a.json')).toBe('data');
    expect(fileKind('a.md')).toBe('text');
    expect(fileKind('a.bin')).toBe('other');
    expect(fileKind('a')).toBe('other');
  });

  it('reads a 3D model by any name CAD and its viewers give one, in any case', () => {
    for (const name of ['a.step', 'a.STP', 'a.stl', 'a.3mf', 'a.FCStd', 'a.glb', 'a.brep']) {
      expect(fileKind(name)).toBe('model');
    }
    for (const name of ['a.brp', 'a.iges', 'a.IGS', 'a.obj']) expect(fileKind(name)).toBe('model');
  });
});

describe('formatFileSize', () => {
  it.each([
    [512, '512 bytes'],
    [2048, '2 KB'],
    [5 * 1024 * 1024, '5.0 MB'],
  ])('%d is %s', (bytes, words) => {
    expect(formatFileSize(bytes)).toBe(words);
  });
});

describe('formatFileAge', () => {
  const now = Date.parse('2026-11-01T12:00:00Z');
  it.each([
    ['2026-11-01T11:59:50Z', 'Just now'],
    ['2026-11-01T12:00:30Z', 'Just now'],
    ['2026-11-01T11:30:00Z', '30 min ago'],
    ['2026-11-01T09:00:00Z', '3 h ago'],
    ['2026-10-31T10:00:00Z', 'Yesterday'],
    ['not a time', ''],
  ])('%s reads as %s', (modTime, words) => {
    expect(formatFileAge(modTime, now)).toBe(words);
  });

  it('names the day of something older, and the year of something from another', () => {
    expect(formatFileAge('2026-10-01T10:00:00Z', now)).toMatch(/1/);
    expect(formatFileAge('2025-10-01T10:00:00Z', now)).toMatch(/2025/);
  });
});

describe('formatFileDate', () => {
  const now = Date.parse('2026-11-01T12:00:00Z');
  it('names the day, and the year only of another one', () => {
    expect(formatFileDate('2026-07-01T12:00:00Z', now)).not.toMatch(/2026/);
    expect(formatFileDate('2025-07-01T12:00:00Z', now)).toMatch(/2025/);
    expect(formatFileDate('not a time', now)).toBe('');
  });
});

describe('sortFiles', () => {
  const files = [
    file('k10.png', 5, '2026-11-01T10:00:00Z'),
    file('k2.png', 9, '2026-11-01T10:00:00Z'),
    file('b/a.png', 1, '2026-11-01T11:00:00Z'),
  ];

  it('puts the newest first, and order within one second falls to the path', () => {
    expect(sortFiles(files, 'newest').map((f) => f.path)).toEqual(['b/a.png', 'k10.png', 'k2.png']);
  });

  it('orders names as a person reads numbers', () => {
    expect(sortFiles(files, 'name').map((f) => f.path)).toEqual(['b/a.png', 'k2.png', 'k10.png']);
  });

  it('puts the largest first', () => {
    expect(sortFiles(files, 'largest').map((f) => f.path)).toEqual([
      'k2.png',
      'k10.png',
      'b/a.png',
    ]);
  });

  it('leaves what it was given as it was', () => {
    const given = [...files];
    sortFiles(given, 'name');
    expect(given).toEqual(files);
  });
});

describe('recentFiles', () => {
  it('is the newest, as many as asked for', () => {
    const files = [
      file('old.png', 1, '2026-01-01T00:00:00Z'),
      file('new.png', 1, '2026-11-01T00:00:00Z'),
      file('mid.png', 1, '2026-06-01T00:00:00Z'),
    ];
    expect(recentFiles(files, 2).map((f) => f.path)).toEqual(['new.png', 'mid.png']);
  });
});

describe('searchFiles', () => {
  const files = [file('kawaii/png/clover.png'), file('kawaii/stickers/clover.svg'), file('n.md')];

  it('finds every word anywhere in the path, in any case', () => {
    expect(searchFiles(files, 'CLOVER').map((f) => f.path)).toHaveLength(2);
    expect(searchFiles(files, 'clover stickers').map((f) => f.path)).toEqual([
      'kawaii/stickers/clover.svg',
    ]);
  });

  it('finds nothing for an empty query or no match', () => {
    expect(searchFiles(files, '   ')).toEqual([]);
    expect(searchFiles(files, 'absent')).toEqual([]);
  });
});

describe('indexFiles', () => {
  const files = [
    file('notes.md', 10),
    file('kawaii/index.json', 20),
    file('kawaii/png/a.png', 30),
    file('kawaii/png/2x/a.png', 40),
    file('out/k1.jpg', 50),
    file('renders/2026/11/a.png', 60),
  ];
  const index = indexFiles(files);

  it('lists the files directly in a folder', () => {
    expect(index.filesIn('').map((f) => f.path)).toEqual(['notes.md']);
    expect(index.filesIn('kawaii').map((f) => f.path)).toEqual(['kawaii/index.json']);
    expect(index.filesIn('absent')).toEqual([]);
  });

  it('lists every file at any depth under a folder', () => {
    expect(index.beneath('kawaii')).toHaveLength(3);
    expect(index.beneath('')).toHaveLength(6);
  });

  it('does not take a folder for one whose name begins the same', () => {
    const near = indexFiles([file('out/a.png'), file('outer/b.png')]);
    expect(near.beneath('out').map((f) => f.path)).toEqual(['out/a.png']);
  });

  it('lists a folder’s folders by name, with all they hold', () => {
    expect(index.foldersIn('')).toEqual([
      { path: 'kawaii', count: 3, bytes: 90 },
      { path: 'out', count: 1, bytes: 50 },
      { path: 'renders', count: 1, bytes: 60 },
    ]);
    expect(index.foldersIn('kawaii')).toEqual([{ path: 'kawaii/png', count: 2, bytes: 70 }]);
    expect(index.foldersIn('absent')).toEqual([]);
  });

  it('knows a folder that holds only folders', () => {
    expect(index.has('renders/2026')).toBe(true);
    expect(index.filesIn('renders/2026')).toEqual([]);
    expect(index.has('nope')).toBe(false);
  });

  it('finds the deepest folder still there, for one whose files have gone', () => {
    expect(index.closest('kawaii/png/gone/deeper')).toBe('kawaii/png');
    expect(index.closest('gone')).toBe('');
    expect(index.closest('')).toBe('');
  });

  it('lists a folder it is given, and its parents, while no file is in it', () => {
    const kept = indexFiles([file('notes.md', 10)], ['.agents/skills', 'notes.md-folder']);
    expect(kept.foldersIn('')).toEqual([
      { path: '.agents', count: 0, bytes: 0 },
      { path: 'notes.md-folder', count: 0, bytes: 0 },
    ]);
    expect(kept.foldersIn('.agents')).toEqual([{ path: '.agents/skills', count: 0, bytes: 0 }]);
    expect(kept.has('.agents/skills')).toBe(true);
    expect(kept.closest('.agents/skills')).toBe('.agents/skills');
    // A folder named again, or one files already make, is listed once with what it holds.
    const both = indexFiles(
      [file('.agents/skills/a/SKILL.md', 5)],
      ['.agents/skills', '.agents/skills']
    );
    expect(both.foldersIn('.agents')).toEqual([{ path: '.agents/skills', count: 1, bytes: 5 }]);
  });

  it('holds up at the scale of a large workspace', () => {
    const many = Array.from({ length: 5000 }, (_, n) => file(`f${n % 40}/g${n % 7}/${n}.png`));
    const large = indexFiles(many);
    expect(large.foldersIn('')).toHaveLength(40);
    expect(large.beneath('f1')).toHaveLength(125);
  });
});

describe('a tree’s rows', () => {
  const files = [
    file('b.md'),
    file('a.md'),
    file('uploads/u.png'),
    file('src/z.py'),
    file('src/lib/util.py'),
    file('src/a10.py'),
    file('src/a9.py'),
    file('captures/c.png'),
  ];
  const index = indexFiles(files);
  const order = { lastFolders: ['uploads', 'captures'] };

  it('draws the top level closed: folders by name, the last folders in their order, then files', () => {
    const rows = treeRows(index, () => false, order);
    expect(rows.map((row) => row.path)).toEqual(['src', 'uploads', 'captures', 'a.md', 'b.md']);
    expect(rows.map((row) => [row.posInSet, row.setSize])).toEqual([
      [1, 5],
      [2, 5],
      [3, 5],
      [4, 5],
      [5, 5],
    ]);
    expect(rows.every((row) => row.depth === 0)).toBe(true);
  });

  it('draws an open folder’s contents under it, a level in, files in natural order', () => {
    const rows = treeRows(index, (folder) => folder === 'src', order);
    expect(rows.slice(0, 5).map((row) => [row.path, row.depth])).toEqual([
      ['src', 0],
      ['src/lib', 1],
      ['src/a9.py', 1],
      ['src/a10.py', 1],
      ['src/z.py', 1],
    ]);
    const src = rows[0];
    expect(src.kind === 'folder' && src.open).toBe(true);
    const lib = rows[1];
    expect(lib.kind === 'folder' && lib.open).toBe(false);
    const file9 = rows[2];
    expect(file9.kind === 'file' && file9.file.path).toBe('src/a9.py');
  });

  it('opens every level asked for, and draws a kept folder that is empty', () => {
    const rows = treeRows(indexFiles(files, ['drafts/new']), () => true);
    expect(rows.map((row) => row.path)).toContain('src/lib/util.py');
    expect(rows.map((row) => row.path)).toContain('drafts/new');
  });

  it('walks thousands of files at once', () => {
    const many = Array.from({ length: 5000 }, (_, n) => file(`f${n % 50}/g${n % 7}/${n}.png`));
    const rows = treeRows(indexFiles(many), () => true);
    expect(rows.filter((row) => row.kind === 'file')).toHaveLength(5000);
    expect(rows.filter((row) => row.kind === 'folder')).toHaveLength(50 + 50 * 7);
  });
});

describe('the folders above a path', () => {
  it('are listed from the top, and the top has none', () => {
    expect(foldersAbove('a/b/c.txt')).toEqual(['a', 'a/b']);
    expect(foldersAbove('c.txt')).toEqual([]);
  });
});

describe('a file’s glyph', () => {
  it('is read off its extension first, then its kind', () => {
    expect(fileIcon('a.ts')).not.toBe(fileIcon('a.md'));
    expect(fileIcon('a.sh')).not.toBe(fileIcon('a.ts'));
    expect(fileIcon('a.csv')).not.toBe(fileIcon('a.json'));
    expect(fileIcon('a.zip')).toBe(fileIcon('b.skill'));
    expect(fileIcon('a.md')).toBe(fileIcon('a.txt'));
    expect(fileIcon('Makefile')).toBe(fileIcon('a.bin'));
  });

  it('is a box for a 3D model', () => {
    expect(fileIcon('cad/plate/model.step')).toBe(Box);
    expect(fileIcon('uploads/part.OBJ')).toBe(Box);
  });
});
