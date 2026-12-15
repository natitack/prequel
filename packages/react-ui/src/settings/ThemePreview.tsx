// Live preview for the theme settings page: a component showcase and a palette grid.
// Palette rows read CSS variables; the chart row computes `chart-2` for the harmony hue.

import { useMemo, useState } from 'react';
import { Eye } from 'lucide-react';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Tabs, TabList, Tab, TabPanel } from '../components/Tabs';
import { Checkbox } from '../components/Checkbox';
import { Switch } from '../components/Switch';
import { Dialog } from '../components/Dialog';
import { useTheme } from '../theme';
import {
  computeStepHex,
  generateHarmonyPalette,
  resolveSecondary,
  HARMONY_PRESETS,
} from '../theme';
import { SettingsCard } from './SettingsCard';

const SCALE_STEPS = Array.from({ length: 12 }, (_, i) => i + 1) as ReadonlyArray<number>;

const NAMED_SCALES = ['primary', 'neutral', 'destructive', 'warning', 'info', 'yellow'] as const;

type NamedScale = (typeof NAMED_SCALES)[number];

interface ScaleRowProps {
  label: string;
  steps: ReadonlyArray<string>;
  testId: string;
}

function ScaleRow({ label, steps, testId }: ScaleRowProps) {
  return (
    <div data-testid={testId}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-medium text-neutral-11 capitalize">{label}</span>
        <span className="text-[10px] text-neutral-10 tabular-nums">{steps.length} steps</span>
      </div>
      <div
        // Rule 1 — a palette grid is a figure, i.e. surface scale.
        className="grid grid-cols-12 gap-px rounded-surface overflow-hidden border border-border-structural"
        role="img"
        aria-label={`${label} scale with 12 steps`}
      >
        {steps.map((color, i) => (
          <div
            key={i}
            className="flex items-end justify-center py-2 min-h-8"
            style={{ backgroundColor: color }}
            title={`${label} step ${i + 1}: ${color}`}
            data-testid={`${testId}-step-${i + 1}`}
          >
            <span className="text-[9px] font-mono text-black/70 mix-blend-difference invert select-none">
              {color}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Cells are `var(--…)` references, so the row tracks the live theme without re-rendering. */
function NamedScaleRow({ name }: { name: NamedScale }) {
  const steps = useMemo(() => SCALE_STEPS.map((i) => `var(--${name}-${i})`), [name]);
  return <ScaleRow label={name} steps={steps} testId={`palette-row-${name}`} />;
}

function ChartScaleRow() {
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
  } = useTheme();

  // Whatever `applyTheme` resolves `--chart-2` to: a secondary accent (rule 9) repoints it, so
  // reading the harmony rotation alone would disagree with the app.
  const chartHue = useMemo(() => {
    const secondary = resolveSecondary(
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
    );
    if (secondary) return secondary.hue;

    const harmonyPalette = generateHarmonyPalette(
      primaryHue,
      resolvedMode,
      lightness,
      chroma,
      harmony
    );
    if (harmonyPalette.hues.length > 0) {
      return harmonyPalette.hues[0];
    }
    const rotations = HARMONY_PRESETS[harmony];
    const rotation = rotations[0] ?? 120;
    return (primaryHue + rotation) % 360;
  }, [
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
  ]);

  const steps = useMemo(
    () => SCALE_STEPS.map((i) => computeStepHex(chartHue, resolvedMode, i - 1, lightness, chroma)),
    [chartHue, resolvedMode, lightness, chroma]
  );

  return <ScaleRow label="chart" steps={steps} testId="palette-row-chart" />;
}

export function PalettePreview() {
  return (
    <div data-testid="palette-preview" className="space-y-3">
      {NAMED_SCALES.map((name) => (
        <NamedScaleRow key={name} name={name} />
      ))}
      <ChartScaleRow />
    </div>
  );
}

export function ComponentShowcase() {
  const [checked, setChecked] = useState(false);
  const [switched, setSwitched] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div data-testid="component-showcase" className="space-y-5">
      {/* Typography scale */}
      <div data-testid="showcase-typography" className="space-y-1">
        <h1 className="text-3xl font-bold text-neutral-12">Heading 1</h1>
        <h2 className="text-2xl font-semibold text-neutral-12">Heading 2</h2>
        <h3 className="text-xl font-semibold text-neutral-12">Heading 3</h3>
        <p className="text-base text-neutral-12">
          Body text — the quick brown fox jumps over the lazy dog.
        </p>
        <p className="text-xs text-neutral-11">Small caption text.</p>
      </div>

      {/* Buttons */}
      <div data-testid="showcase-buttons" className="flex flex-wrap gap-2">
        <Button variant="solid" color="accent" size="sm">
          Primary
        </Button>
        <Button variant="outline" color="neutral" size="sm">
          Secondary
        </Button>
        <Button variant="solid" color="danger" size="sm">
          Destructive
        </Button>
      </div>

      {/* Input */}
      <div data-testid="showcase-input">
        <label
          htmlFor="showcase-input-field"
          className="block text-xs font-medium text-neutral-11 mb-1"
        >
          Sample input
        </label>
        <Input id="showcase-input-field" scale="sm" placeholder="Type to preview focus ring" />
      </div>

      {/* Tabs */}
      <div data-testid="showcase-tabs">
        <Tabs defaultTab="overview">
          <TabList>
            <Tab value="overview">Overview</Tab>
            <Tab value="details">Details</Tab>
          </TabList>
          <TabPanel value="overview">
            <p className="text-sm text-neutral-12">Overview panel.</p>
          </TabPanel>
          <TabPanel value="details">
            <p className="text-sm text-neutral-12">Details panel.</p>
          </TabPanel>
        </Tabs>
      </div>

      {/* Controls row: checkbox + switch (standalone controls + composed labels) */}
      <div data-testid="showcase-controls" className="flex items-center gap-6">
        <div className="inline-flex items-center gap-2">
          <Checkbox id="showcase-checkbox" checked={checked} onCheckedChange={setChecked} />
          <label htmlFor="showcase-checkbox" className="text-sm text-neutral-12 select-none">
            Checkbox
          </label>
        </div>
        <div className="inline-flex items-center gap-2.5">
          <Switch id="showcase-switch" checked={switched} onCheckedChange={setSwitched} />
          <label htmlFor="showcase-switch" className="text-sm text-neutral-12 select-none">
            Switch
          </label>
        </div>
      </div>

      {/* Dialog */}
      <div data-testid="showcase-dialog">
        <Button
          variant="outline"
          color="neutral"
          size="sm"
          onClick={() => setDialogOpen(true)}
          data-testid="showcase-dialog-trigger"
        >
          Open dialog
        </Button>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen} maxWidth="sm">
          <Dialog.Header>Sample dialog</Dialog.Header>
          <Dialog.Body>
            <p className="text-sm text-neutral-12">
              Dialog contents are rendered through the portal stack.
            </p>
          </Dialog.Body>
          <Dialog.Footer>
            <Button variant="solid" color="accent" size="sm" onClick={() => setDialogOpen(false)}>
              Close
            </Button>
          </Dialog.Footer>
        </Dialog>
      </div>
    </div>
  );
}

export interface ThemePreviewProps {
  showPalette?: boolean;
  showComponents?: boolean;
}

export function ThemePreview({
  showPalette = true,
  showComponents = true,
}: ThemePreviewProps = {}) {
  return (
    <SettingsCard icon={Eye} title="Preview">
      <div className="space-y-6">
        {showComponents && <ComponentShowcase />}
        {showPalette && (
          <div className={showComponents ? 'pt-4 border-t border-border-structural' : undefined}>
            <PalettePreview />
          </div>
        )}
      </div>
    </SettingsCard>
  );
}
