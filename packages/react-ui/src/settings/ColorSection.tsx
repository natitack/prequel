/**
 * ColorSection — the accent-colour card: sliders plus a collapsible harmony
 * picker.
 *
 * The harmony picker is deliberately not shared with `SecondarySection`, which
 * renders the same four presets: the two show genuinely different secondary
 * text (a description of the rotation geometry here, a resolved hue and its
 * collision verdict there), so folding them together would produce a component
 * whose only job is to branch on which caller it has.
 */
import { useState } from 'react';
import { Palette, Layers, ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '../lib/cn';
import { useTheme } from '../theme';
import { HARMONY_PRESETS, computeStepHex } from '../theme';
import type { ColorHarmony } from '../theme/types';
import { SettingsCard } from './SettingsCard';
import { ColorSliders } from './ColorSliders';

const HARMONY_OPTIONS: ReadonlyArray<{
  value: ColorHarmony;
  label: string;
  description: string;
}> = [
  { value: 'triadic', label: 'Triadic', description: '3 colors at 120° intervals' },
  { value: 'tetradic', label: 'Tetradic', description: '4 colors at 90° intervals' },
  {
    value: 'split-complementary',
    label: 'Split Complement',
    description: '3 colors around opposite',
  },
  { value: 'complementary', label: 'Complement', description: '1 opposite color' },
];

export interface ColorSectionProps {
  /** The collapsible "Fine-tune" → colour-harmony block. Default true. */
  showHarmony?: boolean;
  showHero?: boolean;
  showQuickPicks?: boolean;
  showReset?: boolean;
  onReset?: () => void;
}

export function ColorSection({
  showHarmony = true,
  showHero = true,
  showQuickPicks = true,
  showReset = false,
  onReset,
}: ColorSectionProps = {}) {
  const { primaryHue, lightness, chroma, harmony, resolvedMode, setHarmony } = useTheme();
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <SettingsCard
      icon={Palette}
      title="Accent Color"
      showReset={showReset}
      onReset={onReset}
      resetAriaLabel="Reset accent color to default"
      resetTestId="color-reset"
    >
      <ColorSliders showHero={showHero} showQuickPicks={showQuickPicks} />

      {showHarmony && (
        <div className="mt-5 pt-4 border-t border-border-structural">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            aria-controls="color-harmony-section"
            data-testid="fine-tune-toggle"
            className="flex items-center gap-1 min-h-11 md:min-h-0 pointer-coarse:min-h-11 text-xs text-neutral-11 hover:text-neutral-12 transition-colors rounded-control focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8"
          >
            {showAdvanced ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span className="font-medium">Fine-tune</span>
          </button>

          {showAdvanced && (
            <div id="color-harmony-section" className="mt-3">
              <div className="flex items-center gap-3 mb-2">
                <div
                  className={cn(
                    'p-2 rounded-control transition-colors',
                    harmony !== 'triadic'
                      ? 'bg-primary-3 text-primary-11'
                      : 'bg-surface-control text-neutral-11'
                  )}
                >
                  <Layers className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <span className="text-sm font-medium text-neutral-12">Color Harmony</span>
                  <div className="text-xs text-neutral-11">
                    How chart and palette colors are derived
                  </div>
                </div>
              </div>
              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Color harmony options"
                data-testid="harmony-options"
              >
                {HARMONY_OPTIONS.map((option) => {
                  const rotations = HARMONY_PRESETS[option.value];
                  const previewHues = [primaryHue, ...rotations.map((r) => (primaryHue + r) % 360)];
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setHarmony(option.value)}
                      aria-pressed={harmony === option.value}
                      className={cn(
                        'px-3 py-1.5 rounded-control text-xs transition-colors border text-left',
                        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8',
                        harmony === option.value
                          ? 'border-primary-9 bg-primary-3 text-primary-11'
                          : 'border-border-structural bg-surface-chrome text-neutral-11 hover:border-neutral-8 hover:text-neutral-12'
                      )}
                    >
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <div className="flex gap-0.5">
                          {previewHues.map((h, i) => (
                            <div
                              key={i}
                              className="w-2.5 h-2.5 rounded-full"
                              style={{
                                backgroundColor: computeStepHex(
                                  h,
                                  resolvedMode,
                                  8,
                                  lightness,
                                  chroma
                                ),
                              }}
                            />
                          ))}
                        </div>
                        <span className="font-medium">{option.label}</span>
                      </div>
                      <span className="block text-[10px] opacity-75">{option.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </SettingsCard>
  );
}
