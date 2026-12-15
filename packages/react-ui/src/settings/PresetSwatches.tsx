// Reads `activePreset`, not the raw `preset` field: the raw field stays null in derived mode,
// so it would show "Custom" permanently there.
// Two shapes: a `tile` grid (default) and a `dot` row.
import { cn } from '../lib/cn';
import { useTheme } from '../theme';
import { THEME_PRESETS, computeStepHex, getAccentColor9, type ThemePresetId } from '../theme';

export type PresetSwatchVariant = 'tile' | 'dot';

/** Scale steps surfaced in a tile's gradient (0-indexed → steps 3/5/7/9/11). */
const PREVIEW_STEPS = [2, 4, 6, 8, 10] as const;

export interface PresetSwatchesProps {
  variant?: PresetSwatchVariant;
  /** Shown when no preset matches. Keyed off `activePreset`, so it holds in either `presetMode`. */
  showCustom?: boolean;
  className?: string;
}

export function PresetSwatches({
  variant = 'tile',
  showCustom = false,
  className,
}: PresetSwatchesProps = {}) {
  const { activePreset, applyPreset, resolvedMode } = useTheme();

  if (variant === 'dot') {
    return (
      <div
        role="group"
        aria-label="Color preset"
        data-testid="preset-swatches"
        className={cn('flex flex-wrap gap-2', className)}
      >
        {THEME_PRESETS.map((p) => {
          const active = activePreset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              aria-label={p.label}
              title={p.label}
              onClick={() => applyPreset(p.id as ThemePresetId)}
              className={cn(
                // The border step is the hover signal: geometry must not move on hover.
                // 44px for touch, the floor used across the package.
                'h-11 w-11 md:h-8 md:w-8 pointer-coarse:h-11 pointer-coarse:w-11 rounded-full border-2 transition-colors',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8',
                active ? 'border-neutral-12' : 'border-border-structural hover:border-neutral-8'
              )}
              style={{
                backgroundColor: getAccentColor9(p.primaryHue, resolvedMode, p.lightness, p.chroma),
              }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <>
      <div
        className={cn('grid grid-cols-4 gap-2', className)}
        role="group"
        aria-label="Theme presets"
        data-testid="preset-grid"
      >
        {THEME_PRESETS.map((p) => {
          const active = activePreset === p.id;
          const steps = PREVIEW_STEPS.map((s) =>
            computeStepHex(p.primaryHue, 'light', s, p.lightness, p.chroma)
          );
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id as ThemePresetId)}
              aria-pressed={active}
              aria-label={`${p.label} preset`}
              className={cn(
                // Control-scale radius: a swatch chip is a control, not a card.
                'flex flex-col items-center gap-1.5 p-2 rounded-control border transition-colors',
                'min-h-11 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8',
                active
                  ? 'border-primary-9 ring-2 ring-primary-8 bg-primary-3'
                  : 'border-border-structural bg-surface-chrome hover:border-neutral-8 hover:bg-neutral-4'
              )}
            >
              <div
                className="flex w-full h-6 rounded-control overflow-hidden"
                role="img"
                aria-label={`${p.label} preview gradient`}
              >
                {steps.map((color, i) => (
                  <div key={i} className="flex-1" style={{ backgroundColor: color }} />
                ))}
              </div>
              <span className="text-xs font-medium text-neutral-12">{p.label}</span>
            </button>
          );
        })}
      </div>

      {showCustom && activePreset === null && (
        <div
          data-testid="preset-custom"
          // Must match the tile radius above, or the two rows disagree by 3px.
          className="mt-3 flex items-center gap-2 p-2 rounded-control border border-primary-9 ring-2 ring-primary-8 bg-primary-3"
        >
          <div className="w-6 h-6 rounded-control border border-dashed border-neutral-8" />
          <span className="text-xs font-medium text-neutral-12">Custom</span>
        </div>
      )}
    </>
  );
}
