import { Tab, TabList, TabPanel, Tabs } from '@workers/react-ui';

// TabPanel renders only inside a Tabs root, so the preview is the full composition.

/** TabPanel shown in its only valid position: inside a Tabs root. */
export function InTabs() {
  return (
    <Tabs defaultTab="overview">
      <TabList>
        <Tab value="overview">Overview</Tab>
        <Tab value="activity">Activity</Tab>
        <Tab value="settings">Settings</Tab>
      </TabList>
      <TabPanel value="overview">
        <p className="text-sm text-neutral-12">Five sessions this week, 48.2 km total.</p>
      </TabPanel>
      <TabPanel value="activity">
        <p className="text-sm text-neutral-12">Morning run, 8.2 km at 5:12 /km.</p>
      </TabPanel>
      <TabPanel value="settings">
        <p className="text-sm text-neutral-12">Units, privacy and export preferences.</p>
      </TabPanel>
    </Tabs>
  );
}

/** `keepMounted` keeps an inactive panel mounted, so an in-progress form keeps its state. */
export function KeepMounted() {
  return (
    <Tabs defaultTab="entry">
      <TabList>
        <Tab value="entry">New set</Tab>
        <Tab value="history">History</Tab>
      </TabList>
      <TabPanel value="entry" keepMounted>
        <p className="text-sm text-neutral-12">
          Kept mounted: a half-typed set survives switching to History and back.
        </p>
      </TabPanel>
      <TabPanel value="history">
        <p className="text-sm text-neutral-12">Unmounted when hidden, like every other panel.</p>
      </TabPanel>
    </Tabs>
  );
}
