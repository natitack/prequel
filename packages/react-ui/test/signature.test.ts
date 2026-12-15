import { describe, it, expect } from 'vitest';
import { themeSignature } from '../src/theme';

const base = {
  resolvedMode: 'light' as const,
  primaryHue: 250,
  lightness: 0.55,
  chroma: 0.12,
  harmony: 'tetradic' as const,
  secondarySource: 'off' as const,
  secondaryHue: null,
  secondaryLightness: null,
  secondaryChroma: null,
  secondaryLock: true,
};

describe('themeSignature', () => {
  it('serializes every colour-affecting field', () => {
    expect(themeSignature(base)).toBe('light:250:0.55:0.12:tetradic:off:null:null:null:true');
  });

  it('keeps resolvedMode as the first segment', () => {
    // `provider.test.tsx` asserts the `dark:` prefix, so the first segment stays fixed.
    expect(themeSignature({ ...base, resolvedMode: 'dark' }).startsWith('dark:')).toBe(true);
  });

  it('changes when ANY colour field changes', () => {
    const sig = themeSignature(base);
    expect(themeSignature({ ...base, resolvedMode: 'dark' })).not.toBe(sig);
    expect(themeSignature({ ...base, primaryHue: 30 })).not.toBe(sig);
    expect(themeSignature({ ...base, lightness: 0.6 })).not.toBe(sig);
    expect(themeSignature({ ...base, chroma: 0.2 })).not.toBe(sig);
    expect(themeSignature({ ...base, harmony: 'triadic' })).not.toBe(sig);
    // A secondary repoints `--chart-2`, so each of its fields must repaint charts too.
    expect(themeSignature({ ...base, secondarySource: 'harmony' })).not.toBe(sig);
    expect(themeSignature({ ...base, secondaryHue: 320 })).not.toBe(sig);
    expect(themeSignature({ ...base, secondaryLightness: 0.6 })).not.toBe(sig);
    expect(themeSignature({ ...base, secondaryChroma: 0.2 })).not.toBe(sig);
    expect(themeSignature({ ...base, secondaryLock: false })).not.toBe(sig);
  });

  it('is stable for equal input', () => {
    expect(themeSignature(base)).toBe(themeSignature({ ...base }));
  });
});
