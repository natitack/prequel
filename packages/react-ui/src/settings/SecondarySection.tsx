// The secondary-accent card. `Custom` exists because `getSemanticHues` shifts the status hues
// toward the primary, so at some hues every preset lands in an unsafe band.
// The collision is surfaced rather than snapped away, since snapping would change a chosen hue.

import { useMemo, useState } from 'react';
import { Blend } from 'lucide-react';
import { Alert } from '../components/Alert';
import { Checkbox } from '../components/Checkbox';
import { SegmentedControl } from '../components/SegmentedControl';
import { useTheme } from '../theme';
import type { ColorHarmony, SecondarySource } from '../theme/types';
import {
  HARMONY_PRESETS,
  computeStepHex,
  getContrastColor,
  parseColorInput,
  checkHueCollision,
  resolveSecondary,
  wcagContrastRatio,
  AA_NORMAL_TEXT,
  SECONDARY_L_TOLERANCE,
  SECONDARY_C_TOLERANCE,
} from '../theme';
import { SettingsCard } from './SettingsCard';

const SOURCE_OPTIONS: Array<{ value: SecondarySource; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'harmony', label: 'Harmony' },
  { value: 'custom', label: 'Custom' },
];

/** Same four presets ColorSection lists, in the same order. */
const HARMONY_OPTIONS: Array<{ value: ColorHarmony; label: string }> = [
  { value: 'triadic', label: 'Triadic' },
  { value: 'tetradic', label: 'Tetradic' },
  { value: 'split-complementary', label: 'Split complement' },
  { value: 'complementary', label: 'Complement' },
];

export interface SecondarySectionProps {
  showReset?: boolean;
  onReset?: () => void;
}

export function SecondarySection({ showReset = false, onReset }: SecondarySectionProps = {}) {
  const {
    primaryHue,
    lightness,
    chroma,
    harmony,
    resolvedMode,
    secondarySource,
    secondaryHue,
    secondaryLightness,
    secondaryChroma,
    secondaryLock,
    setSecondary,
    setHarmony,
  } = useTheme();

  const [colorText, setColorText] = useState('');
  const [colorTextInvalid, setColorTextInvalid] = useState(false);

  // Without a seed, switching to Custom leaves `secondaryHue` null and the secondary stays off.
  const harmonySeedHue = (primaryHue + HARMONY_PRESETS[harmony][0]) % 360;

  const resolved = useMemo(
    () =>
      resolveSecondary(
        primaryHue,
        harmony,
        {
          source: secondarySource,
          hue: secondaryHue ?? undefined,
          lightness: secondaryLightness ?? undefined,
          chroma: secondaryChroma ?? undefined,
          lock: secondaryLock,
        },
        lightness,
        chroma
      ),
    [
      primaryHue,
      harmony,
      secondarySource,
      secondaryHue,
      secondaryLightness,
      secondaryChroma,
      secondaryLock,
      lightness,
      chroma,
    ]
  );

  // Custom needs a hue, and unlocking needs an L/C pair, or the clamp makes the toggle inert.
  function selectSource(next: SecondarySource) {
    if (next !== 'custom') {
      setSecondary({ secondarySource: next });
      return;
    }
    setSecondary({
      secondarySource: 'custom',
      secondaryHue: secondaryHue ?? harmonySeedHue,
    });
  }

  function setLock(locked: boolean) {
    setSecondary({
      secondaryLock: locked,
      // Unlocking seeds from the primary so the sliders start where the locked
      // value was; locking clears them so nothing stale is persisted.
      secondaryLightness: locked ? null : (secondaryLightness ?? lightness),
      secondaryChroma: locked ? null : (secondaryChroma ?? chroma),
    });
  }

  const presetRows = useMemo(
    () =>
      HARMONY_OPTIONS.map((option) => {
        const hue = (primaryHue + HARMONY_PRESETS[option.value][0]) % 360;
        // Uses `option.value`, not the selected `harmony`: picking this row switches to
        // so its rotations are the ones that would own `--chart-3..5`.
        return { ...option, hue, collision: checkHueCollision(hue, primaryHue, option.value) };
      }),
    [primaryHue]
  );

  /** True when no preset clears — the case that makes Custom mandatory. */
  const noPresetClears = presetRows.every((r) => !r.collision.ok);

  const activeCollision = resolved ? checkHueCollision(resolved.hue, primaryHue, harmony) : null;

  const contrast = useMemo(() => {
    if (!resolved) return null;
    const fill = computeStepHex(resolved.hue, resolvedMode, 8, resolved.lightness, resolved.chroma);
    const fg = getContrastColor(resolved.hue, resolved.lightness, resolved.chroma, resolvedMode);
    return wcagContrastRatio(fill, fg);
  }, [resolved, resolvedMode]);

  /** Set the hue from any control other than the paste field. */
  function setHue(hue: number) {
    // A pasted swatch names a color no longer in effect, so it is cleared with the hue change.
    setColorText('');
    setColorTextInvalid(false);
    setSecondary({ secondarySource: 'custom', secondaryHue: hue });
  }

  function commitColorText(value: string) {
    setColorText(value);
    if (!value.trim()) {
      setColorTextInvalid(false);
      return;
    }
    const parsed = parseColorInput(value);
    if (!parsed) {
      setColorTextInvalid(true);
      return;
    }
    setColorTextInvalid(false);
    // Only the hue is taken: L and C stay the primary's unless explicitly unlocked.
    setSecondary({ secondarySource: 'custom', secondaryHue: Math.round(parsed.hue) });
  }

  return (
    <SettingsCard
      icon={Blend}
      title="Secondary accent"
      showReset={showReset}
      onReset={onReset}
      resetAriaLabel="Reset secondary accent to default"
      resetTestId="secondary-reset"
    >
      <p className="text-xs text-neutral-11 mb-3">
        Categories and chart series. Never buttons, links, focus or state.
      </p>

      <SegmentedControl
        ariaLabel="Secondary accent source"
        options={SOURCE_OPTIONS}
        value={secondarySource}
        onChange={selectSource}
      />

      {secondarySource === 'harmony' && (
        <div className="mt-4" data-testid="secondary-harmony-presets">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Secondary harmony presets">
            {presetRows.map((row) => (
              <button
                key={row.value}
                type="button"
                onClick={() => setHarmony(row.value)}
                aria-pressed={harmony === row.value}
                className={[
                  'px-3 py-1.5 rounded-control text-xs border text-left transition-colors',
                  harmony === row.value
                    ? 'border-primary-9 bg-primary-3 text-primary-11'
                    : 'border-border-structural bg-surface-chrome text-neutral-11 hover:text-neutral-12',
                ].join(' ')}
              >
                <span className="flex items-center gap-1.5 mb-0.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: computeStepHex(row.hue, resolvedMode, 8, lightness, chroma),
                    }}
                  />
                  <span className="font-medium">{row.label}</span>
                </span>
                <span className="block text-[10px] opacity-75 tabular-nums">
                  {row.hue}°{row.collision.ok ? '' : ' tight'}
                </span>
              </button>
            ))}
          </div>

          {noPresetClears && (
            <div className="mt-3">
              <Alert variant="warning">
                No harmony preset is clear of a semantic scale at {primaryHue}°. Semantic hues shift
                toward the brand hue, so every rotation lands in one — pick a hue by hand.
              </Alert>
            </div>
          )}
        </div>
      )}

      {secondarySource === 'custom' && (
        <div className="mt-4 space-y-4" data-testid="secondary-custom">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="secondary-hue-slider" className="text-xs font-medium text-neutral-11">
                Hue
              </label>
              <span className="text-xs text-neutral-10 tabular-nums">
                {secondaryHue ?? primaryHue}°
              </span>
            </div>
            <input
              id="secondary-hue-slider"
              data-testid="secondary-hue-slider"
              type="range"
              min="0"
              max="360"
              step="1"
              value={secondaryHue ?? primaryHue}
              onChange={(e) => setHue(Number(e.target.value))}
              aria-valuetext={`${secondaryHue ?? primaryHue} degrees`}
              // The same 44px touch floor as `ThemeSlider`, hand-rolled to paint a gradient.
              className="w-full h-11 py-4 bg-clip-content md:h-3 md:py-0 pointer-coarse:h-11 pointer-coarse:py-4 rounded-full appearance-none cursor-pointer"
              style={{
                background: `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360]
                  .map((h) => computeStepHex(h, resolvedMode, 8, lightness, chroma))
                  .join(', ')})`,
              }}
            />
          </div>

          <div>
            <label
              htmlFor="secondary-color-input"
              className="block text-xs font-medium text-neutral-11 mb-1.5"
            >
              Or paste a colour
            </label>
            <input
              id="secondary-color-input"
              data-testid="secondary-color-input"
              type="text"
              value={colorText}
              onChange={(e) => commitColorText(e.target.value)}
              placeholder="#c94f9a"
              aria-invalid={colorTextInvalid || undefined}
              aria-describedby={colorTextInvalid ? 'secondary-color-error' : undefined}
              className={[
                'w-full min-h-11 md:min-h-0 pointer-coarse:min-h-11 px-3 py-2 text-sm font-mono rounded-control bg-surface-page text-neutral-12',
                'border transition-colors focus:outline-none focus-visible:ring-2',
                'focus-visible:ring-offset-2 focus-visible:ring-primary-8',
                colorTextInvalid ? 'border-destructive-7' : 'border-border-interactive',
              ].join(' ')}
            />
            {colorTextInvalid && (
              <p id="secondary-color-error" className="mt-1 text-xs text-destructive-11">
                Not a colour we can read. Try hex, rgb(), hsl() or oklch().
              </p>
            )}
          </div>
        </div>
      )}

      {secondarySource !== 'off' && (
        <div className="mt-4 pt-3 border-t border-border-structural space-y-3">
          {activeCollision && !activeCollision.ok && (
            <Alert variant="warning">
              <span>
                {resolved?.hue}° is {Math.round(activeCollision.delta)}° from the{' '}
                {activeCollision.conflict} scale.{' '}
                {activeCollision.conflict?.startsWith('chart-')
                  ? 'That is the next chart series — two series the same colour is not two series.'
                  : 'A secondary that reads as a status is worse than no secondary.'}
              </span>
              {activeCollision.suggestion !== null && (
                <button
                  type="button"
                  data-testid="secondary-use-suggestion"
                  onClick={() => setHue(activeCollision.suggestion as number)}
                  className="ml-2 underline underline-offset-2 font-medium tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8 rounded-control"
                >
                  Use {activeCollision.suggestion}°
                </button>
              )}
            </Alert>
          )}

          {contrast !== null && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-11">Contrast on secondary-9</span>
              <span className="flex items-center gap-2">
                <span className="text-neutral-12 tabular-nums">{contrast.toFixed(1)}:1</span>
                <span
                  className={[
                    'px-1.5 py-0.5 rounded-control text-[10px] font-medium',
                    contrast >= AA_NORMAL_TEXT
                      ? 'bg-primary-3 text-primary-11'
                      : 'bg-destructive-3 text-destructive-11',
                  ].join(' ')}
                >
                  {contrast >= AA_NORMAL_TEXT ? 'AA' : 'Fails AA'}
                </span>
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Checkbox checked={secondaryLock} onCheckedChange={setLock} id="secondary-lock" />
            <label htmlFor="secondary-lock" className="text-xs text-neutral-11">
              Lock lightness and vibrancy to the primary
            </label>
          </div>

          {!secondaryLock && resolved && (
            <div className="space-y-3" data-testid="secondary-unlocked-sliders">
              {/* The engine clamps to ±8 L and ±6 C of the primary; the slider bounds mirror that. */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="secondary-lightness-slider"
                    className="text-xs font-medium text-neutral-11"
                  >
                    Brightness
                  </label>
                  <span className="text-xs text-neutral-10 tabular-nums">{resolved.lightness}</span>
                </div>
                <input
                  id="secondary-lightness-slider"
                  data-testid="secondary-lightness-slider"
                  type="range"
                  min={Math.max(0, lightness - SECONDARY_L_TOLERANCE)}
                  max={Math.min(100, lightness + SECONDARY_L_TOLERANCE)}
                  step="1"
                  value={resolved.lightness}
                  onChange={(e) => setSecondary({ secondaryLightness: Number(e.target.value) })}
                  aria-valuetext={`${resolved.lightness}`}
                  className="w-full h-3 rounded-full appearance-none cursor-pointer bg-surface-control"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="secondary-chroma-slider"
                    className="text-xs font-medium text-neutral-11"
                  >
                    Vibrancy
                  </label>
                  <span className="text-xs text-neutral-10 tabular-nums">{resolved.chroma}</span>
                </div>
                <input
                  id="secondary-chroma-slider"
                  data-testid="secondary-chroma-slider"
                  type="range"
                  min={Math.max(0, chroma - SECONDARY_C_TOLERANCE)}
                  max={Math.min(40, chroma + SECONDARY_C_TOLERANCE)}
                  step="1"
                  value={resolved.chroma}
                  onChange={(e) => setSecondary({ secondaryChroma: Number(e.target.value) })}
                  aria-valuetext={`${resolved.chroma}`}
                  className="w-full h-3 rounded-full appearance-none cursor-pointer bg-surface-control"
                />
              </div>
            </div>
          )}

          <p className="text-xs text-neutral-10">Chart 2 follows this hue.</p>
        </div>
      )}
    </SettingsCard>
  );
}
