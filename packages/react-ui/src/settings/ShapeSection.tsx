// Corner-radius slider and live preview. `--radius` seeds the three radius tiers, so this
// one control moves every rounded corner in proportion.
import { Square } from 'lucide-react';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { SettingsCard } from './SettingsCard';
import { ThemeSlider } from './ThemeSlider';

/** Snap-stop values exposed by the radius slider (rem). */
export const RADIUS_STOPS = [0, 0.25, 0.5, 0.75, 1.0] as const;

export interface ShapeSectionProps {
  showReset?: boolean;
  onReset?: () => void;
}

export function ShapeSection({ showReset = false, onReset }: ShapeSectionProps = {}) {
  const { radius, setRadius } = useTheme();
  // Legacy KV rows may lack `radius`; guard it so `.toFixed` and the range input stay finite.
  const safeRadius = typeof radius === 'number' && Number.isFinite(radius) ? radius : 0.5;

  return (
    <SettingsCard
      icon={Square}
      title="Shape"
      showReset={showReset}
      onReset={onReset}
      resetAriaLabel="Reset shape to default"
      resetTestId="shape-reset"
    >
      <div className="space-y-2">
        <ThemeSlider
          id="radius-slider"
          data-testid="radius-slider"
          valueTestId="radius-value"
          name="radius"
          label="Corner radius"
          min={0}
          max={1}
          step={0.25}
          value={safeRadius}
          valueLabel={`${safeRadius.toFixed(2)}rem`}
          ariaValueText={`${safeRadius.toFixed(2)} rem`}
          onChange={setRadius}
        />
        <div className="flex justify-between px-1 text-[10px] text-neutral-10">
          {RADIUS_STOPS.map((stop) => (
            <span key={stop} className="tabular-nums">
              {stop}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-border-structural">
        <div className="text-xs font-medium text-neutral-11 mb-2">Preview</div>
        <div
          data-testid="shape-preview-card"
          className="p-4 bg-surface-page border border-border-structural rounded-surface"
        >
          <div className="text-sm text-neutral-12 mb-3">
            Sample card — corners update in real time
          </div>
          {/* Base UI `Button` may not forward `style`, so the wrapper carries the radius. */}
          <div
            data-testid="shape-preview-button"
            className="inline-block overflow-hidden rounded-control"
          >
            <Button variant="solid" color="accent" size="sm">
              Sample button
            </Button>
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}
