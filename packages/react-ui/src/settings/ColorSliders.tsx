/**
 * Field-level so consumers can pick subsets; `ColorSection` adds the hero and harmony picker.
 * `preset: null` on each commit defeats the provider's heuristic under either `presetMode`.
 */
import { useMemo } from 'react';
import { cn } from '../lib/cn';
import { useTheme } from '../theme';
import {
  PRESET_HUES,
  computeStepHex,
  getAccentColor9,
  getContrastColor,
  oklchToHex,
} from '../theme';
import { ThemeSlider } from './ThemeSlider';

export interface ColorSlidersProps {
  showHero?: boolean;
  showQuickPicks?: boolean;
  layout?: 'stack' | 'grid';
  className?: string;
}

export function ColorSliders({
  showHero = true,
  showQuickPicks = true,
  layout = 'stack',
  className,
}: ColorSlidersProps = {}) {
  const { primaryHue, lightness, chroma, resolvedMode, setThemeValues } = useTheme();

  const seedHex = useMemo(
    () => oklchToHex(lightness / 100, chroma / 100, primaryHue),
    [primaryHue, lightness, chroma]
  );
  const seedContrast = useMemo(
    () => getContrastColor(primaryHue, lightness, chroma),
    [primaryHue, lightness, chroma]
  );

  const hueSlider = (
    <ThemeSlider
      id="color-hue-slider"
      data-testid="hue-slider"
      label="Hue"
      min={0}
      max={360}
      value={primaryHue}
      unit="°"
      ariaValueText={`${Math.round(primaryHue)} degrees`}
      onChange={(v) => setThemeValues({ primaryHue: v, preset: null })}
      trackStyle={{
        background: `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360]
          .map((h) => getAccentColor9(h, resolvedMode, lightness, chroma))
          .join(', ')})`,
      }}
    />
  );

  const lightnessSlider = (
    <ThemeSlider
      id="color-lightness-slider"
      data-testid="lightness-slider"
      label="Brightness"
      min={0}
      max={100}
      value={lightness}
      onChange={(v) => setThemeValues({ lightness: v, preset: null })}
      trackStyle={{
        background: `linear-gradient(to right, ${getAccentColor9(primaryHue, resolvedMode, 10, chroma)}, ${getAccentColor9(
          primaryHue,
          resolvedMode,
          50,
          chroma
        )}, ${getAccentColor9(primaryHue, resolvedMode, 90, chroma)})`,
      }}
    />
  );

  const chromaSlider = (
    <ThemeSlider
      id="color-chroma-slider"
      data-testid="chroma-slider"
      label="Vibrancy"
      min={0}
      max={40}
      value={chroma}
      onChange={(v) => setThemeValues({ chroma: v, preset: null })}
      trackStyle={{
        background: `linear-gradient(to right, ${getAccentColor9(primaryHue, resolvedMode, lightness, 0)}, ${getAccentColor9(
          primaryHue,
          resolvedMode,
          lightness,
          20
        )}, ${getAccentColor9(primaryHue, resolvedMode, lightness, 40)})`,
      }}
    />
  );

  if (layout === 'grid') {
    return (
      <div className={cn('grid gap-4 sm:grid-cols-3', className)}>
        {hueSlider}
        {lightnessSlider}
        {chromaSlider}
      </div>
    );
  }

  return (
    <div className={className}>
      {showHero && (
        <div
          data-testid="color-hero"
          className="w-full h-12 rounded-surface flex items-center justify-center mb-4"
          style={{ backgroundColor: seedHex }}
        >
          <span className="text-lg font-mono font-semibold" style={{ color: seedContrast }}>
            {seedHex}
          </span>
        </div>
      )}

      {hueSlider}

      {showQuickPicks && (
        <div
          className="flex flex-wrap gap-2 mt-2"
          role="group"
          aria-label="Quick hue selection"
          data-testid="hue-quick-picks"
        >
          {PRESET_HUES.map((p) => (
            <button
              key={p.hue}
              type="button"
              onClick={() => setThemeValues({ primaryHue: p.hue, preset: null })}
              title={p.name}
              aria-label={`${p.name} (${p.hue}°)`}
              className={cn(
                'min-h-11 min-w-11 md:min-h-8 md:min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded-full transition-colors',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8',
                primaryHue === p.hue
                  ? // `scale-110` marks selection, not hover.
                    // The offset matches the `subtle` Card's ground, not `neutral-1`.
                    'ring-2 ring-neutral-12 ring-offset-2 ring-offset-surface-chrome scale-110'
                  : 'hover:ring-2 hover:ring-neutral-8 hover:ring-offset-2 hover:ring-offset-surface-chrome'
              )}
              style={{
                backgroundColor: computeStepHex(p.hue, resolvedMode, 8, lightness, chroma),
              }}
            />
          ))}
        </div>
      )}

      <div className="mt-5">{lightnessSlider}</div>
      <div className="mt-4">{chromaSlider}</div>
    </div>
  );
}
