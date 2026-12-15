import { useState } from 'react';
import Brain from 'lucide-react/dist/esm/icons/brain.mjs';
import Folder from 'lucide-react/dist/esm/icons/folder.mjs';
import Wrench from 'lucide-react/dist/esm/icons/wrench.mjs';
import { Chip, Menu, ScrollRail } from '@workers/react-ui';

const METRICS = ['Pace', 'Volume', 'Efficiency', 'Steps', 'Sleep', 'Weight', 'Resting HR'];

/** A row of filters, one on at a time: a pressed chip is a surface, not a colour. */
export function Default() {
  const [metric, setMetric] = useState('Pace');
  return (
    <div className="w-full max-w-sm">
      <ScrollRail label="Metric">
        {METRICS.map((label) => (
          <Chip key={label} pressed={label === metric} onClick={() => setMetric(label)}>
            {label}
          </Chip>
        ))}
      </ScrollRail>
    </div>
  );
}

/** A toggle with a glyph: `aria-pressed` says whether it is on. */
export function Toggle() {
  const [on, setOn] = useState(true);
  return (
    <Chip icon={Brain} pressed={on} onClick={() => setOn((was) => !was)}>
      Reasoning
    </Chip>
  );
}

/** A trigger: the chevron says it opens something, and turns while it is open. */
export function MenuTrigger() {
  const [tools, setTools] = useState(['search']);
  const toggle = (name: string, checked: boolean) =>
    setTools((now) => (checked ? [...now, name] : now.filter((entry) => entry !== name)));
  return (
    <Menu>
      <Menu.Trigger>
        <Chip icon={Wrench} chevron aria-label={`Tools, ${tools.length} of 3 on`}>
          Tools <span className="tabular-nums text-neutral-11">{tools.length}</span>
        </Chip>
      </Menu.Trigger>
      <Menu.Content align="start">
        {['search', 'fetch', 'javascript'].map((name) => (
          <Menu.CheckboxItem
            key={name}
            checked={tools.includes(name)}
            onCheckedChange={(checked) => toggle(name, checked)}
          >
            {name}
          </Menu.CheckboxItem>
        ))}
      </Menu.Content>
    </Menu>
  );
}

/** Both sizes, and a chip that cannot be used. 44px tall below `md` either way. */
export function Sizes() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Chip size="sm">Small</Chip>
      <Chip>Medium</Chip>
      <Chip disabled>Unavailable</Chip>
    </div>
  );
}

/** A long value truncates inside a chip that is allowed to shrink. */
export function Truncated() {
  return (
    <div className="flex w-64 items-center gap-2">
      <Chip chevron className="min-w-0 flex-1 shrink">
        DeepSeek V4 Pro Preview (extended context)
      </Chip>
      <Chip icon={Wrench}>2</Chip>
    </div>
  );
}

/** `trailing` sits after the words, outside their truncation: a long name never cuts its count. */
export function Trailing() {
  return (
    <div className="flex w-56 flex-col items-start gap-2">
      <Chip
        size="sm"
        icon={Folder}
        className="max-w-full"
        trailing={<span className="text-neutral-11">128</span>}
      >
        A folder whose name runs far past the pill
      </Chip>
      <Chip icon={Wrench} chevron trailing={<span className="text-neutral-11">2</span>}>
        Tools
      </Chip>
    </div>
  );
}
