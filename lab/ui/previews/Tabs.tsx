import { Tab, TabList, TabPanel, Tabs } from '@workers/react-ui';

// Tabs works either way. Uncontrolled (`defaultTab`, or nothing) selects the first mounted tab.
// Controlled (`value` + `onValueChange`) keeps the selection when the tabs are rebuilt.
// `value` without `onValueChange` is a frozen tab set, and dev-warns in this bundle.
// TabList holds the triggers, TabPanel the content for each value.
const noop = () => {};

/** The canonical composition: root + list + panels. */
export function Default() {
  return (
    <Tabs defaultTab="overview">
      <TabList>
        <Tab value="overview">Overview</Tab>
        <Tab value="activity">Activity</Tab>
        <Tab value="settings">Settings</Tab>
      </TabList>
      <TabPanel value="overview">
        <p className="text-sm text-neutral-12">
          Five sessions this week, 48.2 km total. Training load is trending up gently.
        </p>
      </TabPanel>
      <TabPanel value="activity">
        <p className="text-sm text-neutral-12">Most recent: Morning run, 8.2 km at 5:12 /km.</p>
      </TabPanel>
      <TabPanel value="settings">
        <p className="text-sm text-neutral-12">Units, privacy and export preferences.</p>
      </TabPanel>
    </Tabs>
  );
}

/**
 * The controlled form: the parent owns the selection, and a URL or shortcut can move it.
 */
export function Controlled() {
  return (
    <Tabs value="zones" onValueChange={noop}>
      <TabList>
        <Tab value="pace">Pace</Tab>
        <Tab value="zones">Heart-rate zones</Tab>
        <Tab value="splits">Splits</Tab>
      </TabList>
      <TabPanel value="pace">
        <p className="text-sm text-neutral-12">Average 5:12 /km.</p>
      </TabPanel>
      <TabPanel value="zones">
        <p className="text-sm text-neutral-12">
          The parent pinned this panel; the strip cannot move without its callback.
        </p>
      </TabPanel>
      <TabPanel value="splits">
        <p className="text-sm text-neutral-12">Kilometre splits.</p>
      </TabPanel>
    </Tabs>
  );
}

/** A different `defaultTab` selects a different panel — the selection axis. */
export function SecondTabSelected() {
  return (
    <Tabs defaultTab="zones">
      <TabList>
        <Tab value="pace">Pace</Tab>
        <Tab value="zones">Heart-rate zones</Tab>
      </TabList>
      <TabPanel value="pace">
        <p className="text-sm text-neutral-12">Average 5:12 /km, best split 4:31 /km.</p>
      </TabPanel>
      <TabPanel value="zones">
        <div className="flex flex-col gap-2">
          {[
            ['Zone 2 — easy', '38 min'],
            ['Zone 3 — steady', '14 min'],
            ['Zone 4 — threshold', '6 min'],
          ].map(([label, time]) => (
            <div key={label} className="flex items-center justify-between gap-4">
              <span className="text-sm text-neutral-12">{label}</span>
              <span className="text-sm tabular-nums text-neutral-11">{time}</span>
            </div>
          ))}
        </div>
      </TabPanel>
    </Tabs>
  );
}

/** Two tabs is the common minimum — a compact switch between related views. */
export function TwoTabs() {
  return (
    <Tabs defaultTab="preview">
      <TabList>
        <Tab value="preview">Preview</Tab>
        <Tab value="source">Source</Tab>
      </TabList>
      <TabPanel value="preview">
        <p className="text-sm text-neutral-12">Rendered output of the page.</p>
      </TabPanel>
      <TabPanel value="source">
        <p className="text-sm text-neutral-12">Raw MyST markdown.</p>
      </TabPanel>
    </Tabs>
  );
}
