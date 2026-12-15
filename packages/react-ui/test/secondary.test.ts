/**
 * Secondary accent resolution and hue-safety guardrails, with numbers measured from `oklch.ts`.
 */
import { describe, it, expect } from 'vitest';
import {
  resolveSecondary,
  checkHueCollision,
  nearestClearHue,
  hueDelta,
  SECONDARY_DEFAULT,
  MIN_SEMANTIC_DELTA,
  MIN_PRIMARY_DELTA,
  MIN_CHART_DELTA,
} from '../src/theme/secondary';
import { getSemanticHues, HARMONY_PRESETS, CHART_ROTATION_SLOTS } from '../src/theme/oklch';
import type { ColorHarmony } from '../src/theme/types';

const ALL_HARMONIES = Object.keys(HARMONY_PRESETS) as ColorHarmony[];

/**
 * Accent hues: 263 ('blue'), 149 ('green'), and the shared default 140.
 * 18 ('rose') is where the shifted error scale lands on the primary; every harmony clears there.
 */
const BLUE = 263;
const GREEN = 149;
const DEFAULT_HUE = 140;
const ROSE = 18;

describe('hueDelta', () => {
  it('is the shortest arc, in either direction', () => {
    expect(hueDelta(0, 350)).toBe(10);
    expect(hueDelta(350, 0)).toBe(10);
    expect(hueDelta(0, 180)).toBe(180);
    expect(hueDelta(0, 181)).toBe(179);
  });

  it('normalises out-of-range and negative angles', () => {
    expect(hueDelta(-10, 10)).toBe(20);
    expect(hueDelta(370, 10)).toBe(0);
  });
});

describe('resolveSecondary', () => {
  it("writes nothing when the source is 'off' — the default", () => {
    expect(resolveSecondary(DEFAULT_HUE, 'triadic', SECONDARY_DEFAULT, 59, 19)).toBeNull();
    expect(resolveSecondary(BLUE, 'tetradic', { source: 'off' }, 59, 19)).toBeNull();
    expect(resolveSecondary(DEFAULT_HUE, 'triadic')).toBeNull();
  });

  it('takes the FIRST rotation of the selected harmony preset', () => {
    const at = (harmony: Parameters<typeof resolveSecondary>[1], primary: number) =>
      resolveSecondary(primary, harmony, { source: 'harmony' }, 59, 19)?.hue;

    expect(at('tetradic', GREEN)).toBe(239);
    expect(at('triadic', GREEN)).toBe(269);
    expect(at('split-complementary', GREEN)).toBe(299);
    expect(at('complementary', GREEN)).toBe(329);

    expect(at('tetradic', BLUE)).toBe(353);
    expect(at('triadic', BLUE)).toBe(23);
    expect(at('split-complementary', BLUE)).toBe(53);
    expect(at('complementary', BLUE)).toBe(83);

    expect(at('triadic', ROSE)).toBe(138);
  });

  it('normalises a custom hue into 0-360', () => {
    const custom = (hue: number) =>
      resolveSecondary(BLUE, 'triadic', { source: 'custom', hue }, 59, 19)?.hue;
    expect(custom(320)).toBe(320);
    expect(custom(400)).toBe(40);
    expect(custom(-40)).toBe(320);
  });

  it("returns null for a 'custom' source with no usable hue", () => {
    // Source 'custom' with no seeded hue is silently off; the settings UI must never leave it so.
    expect(resolveSecondary(BLUE, 'triadic', { source: 'custom' }, 59, 19)).toBeNull();
    expect(resolveSecondary(BLUE, 'triadic', { source: 'custom', hue: NaN }, 59, 19)).toBeNull();
  });

  it('inherits the primary L/C when locked, ignoring any supplied values', () => {
    const r = resolveSecondary(
      BLUE,
      'triadic',
      { source: 'custom', hue: 320, lock: true, lightness: 90, chroma: 40 },
      59,
      19
    );
    expect(r).toEqual({ hue: 320, lightness: 59, chroma: 19 });
  });

  it('clamps an unlocked L/C to the primary +- tolerance', () => {
    const unlocked = (lightness?: number, chroma?: number) =>
      resolveSecondary(
        BLUE,
        'triadic',
        { source: 'custom', hue: 320, lock: false, lightness, chroma },
        59,
        19
      );

    expect(unlocked(80)?.lightness).toBe(67); // 59 + 8
    expect(unlocked(30)?.lightness).toBe(51); // 59 - 8
    expect(unlocked(undefined, 40)?.chroma).toBe(25); // 19 + 6
    expect(unlocked(undefined, 0)?.chroma).toBe(13); // 19 - 6
  });

  it('unlocking without an L/C is a no-op, not a silent drift', () => {
    // Lock release seeds L and C: without them the clamp's fallback equals the locked branch.
    const locked = resolveSecondary(BLUE, 'triadic', { source: 'custom', hue: 320 }, 59, 19);
    const unlocked = resolveSecondary(
      BLUE,
      'triadic',
      { source: 'custom', hue: 320, lock: false },
      59,
      19
    );
    expect(unlocked).toEqual(locked);

    const moved = resolveSecondary(
      BLUE,
      'triadic',
      { source: 'custom', hue: 320, lock: false, lightness: 65 },
      59,
      19
    );
    expect(moved?.lightness).toBe(65);
  });
});

describe('checkHueCollision', () => {
  it.each([
    [269, GREEN, 'tetradic', true, null, 180],
    [239, GREEN, 'tetradic', false, 'info', 19],
    [108, ROSE, 'tetradic', true, null, 180],
    [23, BLUE, 'triadic', false, 'error', 13],
    [53, BLUE, 'split-complementary', false, 'warning', 13],
    [83, BLUE, 'complementary', false, 'yellow', 17],
    [353, BLUE, 'tetradic', false, 'error', 17],
    // 320 clears under triadic but not tetradic, where --chart-5 owns 308.
    [320, BLUE, 'triadic', true, null, 180],
    [230, DEFAULT_HUE, 'tetradic', false, 'info', 10],
  ] as const)(
    'hue %i at primary %i (%s) → ok=%s (%s, Δ%i)',
    (hue, primary, harmony, ok, conflict, delta) => {
      const result = checkHueCollision(hue, primary, harmony);
      expect(result.ok).toBe(ok);
      expect(result.conflict).toBe(conflict);
      expect(Math.round(result.delta)).toBe(delta);
      expect(result.suggestion === null).toBe(ok);
    }
  );

  it('reports the primary itself as a conflict when a custom hue is too close', () => {
    // Unreachable via 'harmony', whose first rotations all clear MIN_PRIMARY_DELTA.
    const result = checkHueCollision(280, BLUE, 'tetradic');
    expect(result.ok).toBe(false);
    expect(result.conflict).toBe('primary');
    expect(result.delta).toBeLessThan(MIN_PRIMARY_DELTA);
  });

  it('treats an exact semantic coincidence as a collision, not a near miss', () => {
    const semantics = getSemanticHues(BLUE);
    const result = checkHueCollision(semantics.error, BLUE, 'tetradic');
    expect(result.ok).toBe(false);
    expect(result.conflict).toBe('error');
    expect(result.delta).toBe(0);
  });
});

describe('the chart-rotation constraint', () => {
  it('covers the harmony rotations that still own --chart-3..5', () => {
    // A custom 143 clears every semantic hue yet duplicates `--chart-3`, so rotations are guarded.
    const secondRotation = (BLUE + HARMONY_PRESETS.triadic[1]) % 360;
    expect(secondRotation).toBe(143);

    const hit = checkHueCollision(143, BLUE, 'triadic');
    expect(hit.ok).toBe(false);
    expect(hit.conflict).toBe('chart-3');
    expect(hit.delta).toBe(0);
    // The suggestion must clear rotations too, or the UI offers a button that changes nothing.
    expect(checkHueCollision(hit.suggestion as number, BLUE, 'triadic').ok).toBe(true);
  });

  it('catches the near miss the semantic-only guardrail waved through', () => {
    // Health's tetradic fourth rotation (308) owns `--chart-5`; 320 is 12 degrees from it.
    expect((BLUE + HARMONY_PRESETS.tetradic[3]) % 360).toBe(308);

    const tight = checkHueCollision(320, BLUE, 'tetradic');
    expect(tight.ok).toBe(false);
    expect(tight.conflict).toBe('chart-5');
    expect(Math.round(tight.delta)).toBe(12);
  });

  it('never reports the FIRST rotation — the secondary overwrites it', () => {
    // `source: 'harmony'` lands on its own first rotation, so only a semantic conflict is reported.
    expect(checkHueCollision(23, BLUE, 'triadic').conflict).toBe('error');
    expect(checkHueCollision(239, GREEN, 'tetradic').conflict).toBe('info');
  });

  it('has no rotation constraint at all under complementary', () => {
    // Only one rotation, which the secondary takes, so `--chart-3..5` are removed.
    expect(HARMONY_PRESETS.complementary).toHaveLength(1);
    for (let hue = 0; hue < 360; hue++) {
      const result = checkHueCollision(hue, BLUE, 'complementary');
      expect(result.conflict?.startsWith('chart-') ?? false, `${hue}°`).toBe(false);
    }
  });

  it('only guards the rotations that reach a --chart-N slot', () => {
    // `CHART_ROTATION_SLOTS` bounds what `applyTheme` paints; a fifth rotation owns no variable.
    for (const harmony of ALL_HARMONIES) {
      expect(HARMONY_PRESETS[harmony].length).toBeLessThanOrEqual(CHART_ROTATION_SLOTS);
    }
  });

  it('clears the three hues the products actually ship', () => {
    expect(checkHueCollision(340, BLUE, 'tetradic').ok).toBe(true);
    expect(checkHueCollision(269, GREEN, 'tetradic').ok).toBe(true);
    expect(checkHueCollision(260, DEFAULT_HUE, 'triadic').ok).toBe(true);
  });

  it('leaves health’s shipped hue real margin, not a threshold graze', () => {
    // 340 keeps slack: 320 grazes the 18 degree floor and 332 clears it by exactly 24.
    expect(hueDelta(340, (BLUE + HARMONY_PRESETS.tetradic[3]) % 360)).toBe(32);
    expect(MIN_CHART_DELTA).toBeLessThan(32);
  });
});

describe('the guardrail, per product', () => {
  it('NO harmony preset clears at health’s primary — which is why custom exists', () => {
    for (const harmony of ALL_HARMONIES) {
      const hue = (BLUE + HARMONY_PRESETS[harmony][0]) % 360;
      expect(checkHueCollision(hue, BLUE, harmony).ok, `${harmony} → ${hue}°`).toBe(false);
    }
  });

  it('EVERY harmony preset clears at the rose primary', () => {
    for (const harmony of ALL_HARMONIES) {
      const hue = (ROSE + HARMONY_PRESETS[harmony][0]) % 360;
      expect(checkHueCollision(hue, ROSE, harmony).ok, `${harmony} → ${hue}°`).toBe(true);
    }
  });

  it('the destructive scale sits ON the brand hue at the rose primary', () => {
    // Not a secondary bug: `shiftHueToward` moves error 25 to 18, a 7 degree move, not a clamp.
    expect(getSemanticHues(ROSE).error).toBe(ROSE);
  });

  it("collides on every accent hue's tetradic rotation", () => {
    expect(checkHueCollision((BLUE + 90) % 360, BLUE, 'tetradic').ok).toBe(false); // 353, error
    expect(checkHueCollision((GREEN + 90) % 360, GREEN, 'tetradic').ok).toBe(false); // 239, info
    expect(checkHueCollision((DEFAULT_HUE + 90) % 360, DEFAULT_HUE, 'tetradic').ok).toBe(false); // 230, info
  });
});

describe('nearestClearHue', () => {
  it('returns a hue that actually clears, for every colliding preset', () => {
    const colliding = [
      [239, GREEN, 'tetradic'],
      [23, BLUE, 'triadic'],
      [53, BLUE, 'split-complementary'],
      [83, BLUE, 'complementary'],
      [353, BLUE, 'tetradic'],
      [230, DEFAULT_HUE, 'tetradic'],
      [143, BLUE, 'triadic'],
      [320, BLUE, 'tetradic'],
    ] as const;

    for (const [hue, primary, harmony] of colliding) {
      const suggestion = nearestClearHue(hue, primary, harmony);
      expect(
        checkHueCollision(suggestion, primary, harmony).ok,
        `${hue}° @ ${primary}° (${harmony})`
      ).toBe(true);
    }
  });

  it('leaves an already-clear hue alone', () => {
    expect(nearestClearHue(320, BLUE, 'triadic')).toBe(320);
    expect(nearestClearHue(269, GREEN, 'tetradic')).toBe(269);
    expect(nearestClearHue(340, BLUE, 'tetradic')).toBe(340);
  });

  it('moves a hue that only a rotation makes unsafe', () => {
    // Under the semantic-only walk, `checkHueCollision` could suggest the hue it had just rejected.
    expect(nearestClearHue(320, BLUE, 'tetradic')).not.toBe(320);
    expect(nearestClearHue(143, BLUE, 'triadic')).not.toBe(143);
  });

  it('lands at EXACTLY the threshold of whichever constraint binds', () => {
    // The nearest clear hue, not a comfortable one: the tripwire for semantic table edits.
    for (const [hue, primary, harmony] of [
      [239, GREEN, 'tetradic'],
      [23, BLUE, 'triadic'],
      [83, BLUE, 'complementary'],
      [320, BLUE, 'tetradic'],
      [143, BLUE, 'triadic'],
    ] as const) {
      const suggestion = nearestClearHue(hue, primary, harmony);
      const semanticMargin = Math.min(
        ...Object.values(getSemanticHues(primary)).map((s) => hueDelta(suggestion, s))
      );
      const rotationMargin = Math.min(
        ...HARMONY_PRESETS[harmony]
          .slice(1, CHART_ROTATION_SLOTS)
          .map((r) => hueDelta(suggestion, (primary + r) % 360)),
        Infinity
      );
      const label = `${hue}° @ ${primary}° (${harmony})`;

      expect(Math.round(semanticMargin), label).toBeGreaterThanOrEqual(MIN_SEMANTIC_DELTA);
      expect(Math.round(rotationMargin), label).toBeGreaterThanOrEqual(MIN_CHART_DELTA);
      const grazes =
        Math.round(semanticMargin) === MIN_SEMANTIC_DELTA ||
        Math.round(rotationMargin) === MIN_CHART_DELTA ||
        Math.round(hueDelta(suggestion, primary)) === MIN_PRIMARY_DELTA;
      expect(grazes, `${label} → ${suggestion}° should sit ON a threshold`).toBe(true);
    }
  });
});
