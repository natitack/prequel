import { useState } from 'react';
import { Badge, Chip, Combobox, TextLink } from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  primaryStory: 'Models',
  minHeight: 640,
};

// Combobox is one component, not a compound: rows come from `renderItem`, the
// trigger from `renderValue`. Below md the panel opens in a BottomSheet; at md
// and above it is a popover anchored to the trigger. `defaultOpen` is what makes
// the open state renderable in a screenshot.

interface Unit {
  id: string;
  label: string;
}

const UNITS: Unit[] = [
  { id: 'km', label: 'Kilometres' },
  { id: 'mi', label: 'Miles' },
  { id: 'm', label: 'Metres' },
  { id: 'yd', label: 'Yards' },
  { id: 'ft', label: 'Feet' },
];

interface Model {
  slug: string;
  name: string;
  /** USD per million tokens. */
  input: number;
  output: number;
  tools: boolean;
  vision: boolean;
}

const VENDORS = ['Anthropic', 'Google', 'Meta', 'Mistral', 'OpenAI', 'Qwen', 'DeepSeek', 'xAI'];
const FAMILIES = ['Nano', 'Mini', 'Flash', 'Small', 'Medium', 'Large', 'Pro', 'Max'];
const TIERS = ['', ' Turbo', ' Preview'];

// 128 deterministic rows — no randomness, so two captures are comparable.
const MODELS: Model[] = VENDORS.flatMap((vendor, v) =>
  FAMILIES.flatMap((family, f) =>
    TIERS.filter((_, t) => (v + f + t) % 2 === 0 || t === 0).map((tier, t) => {
      const name = `${vendor} ${family}${tier}`;
      return {
        slug: name.toLowerCase().replace(/\s+/g, '-').replace('-', '/'),
        name,
        input: Number(((f + 1) * 0.15 + v * 0.05).toFixed(2)),
        output: Number(((f + 1) * 0.6 + v * 0.2 + t * 0.1).toFixed(2)),
        tools: (v + f) % 3 !== 0,
        vision: (v + f + t) % 4 === 0,
      };
    })
  )
);

const unitToString = (unit: Unit) => unit.label;
const unitToKey = (unit: Unit) => unit.id;
const modelToString = (model: Model) => model.name;
const modelToKey = (model: Model) => model.slug;

/**
 * Every query word must appear in the name or the slug, and names that start
 * with the query rank first — the kind of matching `filter` exists for.
 */
function filterModels(models: Model[], query: string): Model[] {
  const words = query.toLowerCase().split(/\s+/);
  const rank = (model: Model) => (model.name.toLowerCase().startsWith(words[0]) ? 0 : 1);
  return models
    .filter((model) => {
      const haystack = `${model.name} ${model.slug}`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    })
    .sort((a, b) => rank(a) - rank(b));
}

function ModelRow({ model }: { model: Model }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="min-w-0 truncate font-medium text-neutral-12">{model.name}</span>
        {model.tools && (
          <Badge variant="outline" color="neutral" size="sm">
            Tools
          </Badge>
        )}
        {model.vision && (
          <Badge variant="outline" color="info" size="sm">
            Vision
          </Badge>
        )}
      </div>
      <div className="flex items-baseline justify-between gap-3 text-xs text-neutral-11">
        <span className="min-w-0 truncate font-mono">{model.slug}</span>
        <span className="shrink-0 tabular-nums">
          ${model.input.toFixed(2)} in · ${model.output.toFixed(2)} out
        </span>
      </div>
    </div>
  );
}

/** A short list with the default rows: `itemToString` is the row and the trigger. */
export function Default() {
  const [unit, setUnit] = useState<Unit | null>(UNITS[0]);
  return (
    <div className="w-full max-w-xs">
      <Combobox
        label="Distance unit"
        items={UNITS}
        value={unit}
        onValueChange={setUnit}
        itemToString={unitToString}
        itemToKey={unitToKey}
        searchPlaceholder="Search units…"
      />
    </div>
  );
}

/**
 * The case it exists for: about a hundred models, rich rows through
 * `renderItem`, a ranking `filter`, and a `toolbar` of chips that narrows
 * `items` before the search runs. Shown open.
 */
export function Models() {
  const [model, setModel] = useState<Model | null>(MODELS[12]);
  const [vision, setVision] = useState(false);
  const [tools, setTools] = useState(false);
  const items = MODELS.filter((entry) => (!vision || entry.vision) && (!tools || entry.tools));
  return (
    <div className="w-full max-w-xs">
      <Combobox
        defaultOpen
        label="Model"
        items={items}
        toolbar={
          <>
            <Chip size="sm" pressed={vision} onClick={() => setVision(!vision)}>
              Images
            </Chip>
            <Chip size="sm" pressed={tools} onClick={() => setTools(!tools)}>
              Tools
            </Chip>
          </>
        }
        value={model}
        onValueChange={setModel}
        itemToString={modelToString}
        itemToKey={modelToKey}
        filter={filterModels}
        renderItem={(item) => <ModelRow model={item} />}
        renderValue={(item) => (item ? item.name : 'Choose a model…')}
        searchPlaceholder="Search models…"
        emptyMessage="No model matches that search"
      />
    </div>
  );
}

/** Trigger scales — the same sm/md/lg vocabulary as SelectTrigger and Input. */
export function Scales() {
  return (
    <div className="flex w-full max-w-xs flex-col gap-3">
      {(['sm', 'md', 'lg'] as const).map((scale) => (
        <Combobox
          key={scale}
          scale={scale}
          label={`Distance unit, ${scale}`}
          items={UNITS}
          value={UNITS[1]}
          onValueChange={() => {}}
          itemToString={unitToString}
          itemToKey={unitToKey}
        />
      ))}
    </div>
  );
}

/** Disabled: the trigger dims and does not open. */
export function Disabled() {
  return (
    <div className="w-full max-w-xs">
      <Combobox
        disabled
        label="Distance unit"
        items={UNITS}
        value={UNITS[0]}
        onValueChange={() => {}}
        itemToString={unitToString}
        itemToKey={unitToKey}
      />
    </div>
  );
}

/** No value yet, and a list with nothing in it: the empty message stands in. */
export function Empty() {
  return (
    <div className="w-full max-w-xs">
      <Combobox<Unit>
        defaultOpen
        label="Distance unit"
        items={[]}
        value={null}
        onValueChange={() => {}}
        itemToString={unitToString}
        itemToKey={unitToKey}
        placeholder="Choose a unit…"
        emptyMessage="No units to choose from"
      />
    </div>
  );
}

/** `trigger="icon"`: the value is a link beside the picker; a chevron opens the list. */
export function IconTrigger() {
  const [unit, setUnit] = useState<Unit | null>(UNITS[0]);
  return (
    <div className="flex max-w-xs items-center justify-end gap-1">
      <TextLink href="#unit">{unit?.label ?? 'No unit'}</TextLink>
      <Combobox
        label="Unit"
        trigger="icon"
        align="end"
        items={UNITS}
        value={unit}
        onValueChange={setUnit}
        itemToString={(item) => item.label}
        itemToKey={(item) => item.id}
      />
    </div>
  );
}

/** `trigger="chip"`: a picker in a row of chips, its value truncating before the row breaks. */
export function ChipTrigger() {
  const [model, setModel] = useState<Model | null>(MODELS[3]);
  return (
    <div className="flex w-full max-w-sm items-center gap-2">
      <Combobox
        label="Model"
        trigger="chip"
        items={MODELS}
        value={model}
        onValueChange={setModel}
        itemToString={modelToString}
        itemToKey={modelToKey}
        filter={filterModels}
        triggerClassName="min-w-0 flex-1 shrink"
      />
      <span className="shrink-0 text-sm text-neutral-11">Tools 2</span>
    </div>
  );
}

/**
 * `footer` is a row under the list about the selected item. It survives a query that
 * matches nothing, and it is the last Tab stop in the panel.
 */
export function WithFooter() {
  const [model, setModel] = useState<Model | null>(MODELS[5]);
  return (
    <div className="w-full max-w-xs">
      <Combobox
        defaultOpen
        label="Model"
        items={MODELS}
        value={model}
        onValueChange={setModel}
        itemToString={modelToString}
        itemToKey={modelToKey}
        filter={filterModels}
        renderItem={(item) => <ModelRow model={item} />}
        searchPlaceholder="Search models…"
        footer={<TextLink href="#model">Read about {model?.name ?? 'the chosen model'}</TextLink>}
      />
    </div>
  );
}
