import { Tab, TabList, TabPanel, Tabs } from '@workers/react-ui';

// TabList only renders inside a Tabs root — outside it there is no context to read,
// so the honest preview is the full composition with TabList highlighted.

/** TabList shown in its only valid position: inside a Tabs root. */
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
