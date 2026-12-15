import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { downloadBlob, toFilenameStem } from '../src/lib/download';

describe('downloadBlob', () => {
  const createObjectURL = vi.fn(() => 'blob:mock-url');
  const revokeObjectURL = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('creates an object URL and names the download', () => {
    const anchors: HTMLAnchorElement[] = [];
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
      anchors.push(this);
    };

    downloadBlob(new Blob(['x'], { type: 'text/csv' }), 'report.csv');

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchors).toHaveLength(1);
    expect(anchors[0].download).toBe('report.csv');
    expect(anchors[0].href).toContain('blob:mock-url');

    HTMLAnchorElement.prototype.click = originalClick;
  });

  // Some browsers ignore a click on a detached anchor — the previous private
  // copy of this helper never appended, which is a latent failure.
  it('has the anchor in the document at click time, and removes it after', () => {
    let inDocumentAtClick: boolean | null = null;
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
      inDocumentAtClick = document.body.contains(this);
    };

    downloadBlob(new Blob(['x']), 'a.txt');

    expect(inDocumentAtClick).toBe(true);
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);

    HTMLAnchorElement.prototype.click = originalClick;
  });

  // Revoking synchronously after click() races the browser's read of the blob
  // and fails for large files — which a multi-hundred-KB PDF is.
  it('defers revokeObjectURL past the click', () => {
    downloadBlob(new Blob(['x']), 'a.txt');
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });
});

describe('toFilenameStem', () => {
  it('lowercases and hyphenates', () => {
    expect(toFilenameStem('Your Coaching Report', 'x')).toBe('your-coaching-report');
  });

  it('strips characters no filesystem accepts', () => {
    expect(toFilenameStem('a/b\\c:d*e?f"g<h>i|j', 'x')).toBe('abcdefghij');
  });

  it('strips leading dots so no hidden file is produced', () => {
    expect(toFilenameStem('...hidden', 'x')).toBe('hidden');
  });

  it('truncates a very long title', () => {
    expect(toFilenameStem('a'.repeat(200), 'x').length).toBeLessThanOrEqual(80);
  });

  it('falls back rather than yielding a bare extension', () => {
    expect(toFilenameStem('', 'chart')).toBe('chart');
    expect(toFilenameStem(undefined, 'chart')).toBe('chart');
    expect(toFilenameStem('///', 'chart')).toBe('chart');
  });
});
