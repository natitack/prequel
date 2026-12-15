import { useState } from 'react';
import Bell from 'lucide-react/dist/esm/icons/bell.mjs';
import Palette from 'lucide-react/dist/esm/icons/palette.mjs';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.mjs';
import User from 'lucide-react/dist/esm/icons/user.mjs';
import { Button, Card, CardContent, EmptyState, Switch } from '@workers/react-ui';
import { SettingsLayout, type SettingsLinkProps } from '@workers/react-ui/settings';
import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = { layout: 'single', primaryStory: 'Default' };

const SECTIONS = [
  { id: 'notifications', title: 'Notifications', icon: Bell },
  { id: 'appearance', title: 'Appearance', icon: Palette },
  { id: 'security', title: 'Security', icon: ShieldCheck },
  { id: 'account', title: 'Account', icon: User },
];

// A real app passes a wrapper around its router's Link; the preview keeps the
// section in state so the stage needs no router.
function useSection(initial: string | null) {
  const [current, setCurrent] = useState(initial);
  function PreviewLink({ section, children, ...rest }: SettingsLinkProps) {
    return (
      <a
        href={section === null ? '#settings' : `#settings-${section}`}
        onClick={(event) => {
          event.preventDefault();
          setCurrent(section);
        }}
        {...rest}
      >
        {children}
      </a>
    );
  }
  return { current, setCurrent, PreviewLink };
}

function Pane({ current }: { current: string | null }) {
  if (current === 'notifications') {
    return (
      <Card variant="subtle">
        <CardContent className="flex items-center justify-between gap-4">
          <label htmlFor="preview-digest" className="text-sm text-neutral-12">
            Weekly digest
          </label>
          <Switch id="preview-digest" defaultChecked />
        </CardContent>
      </Card>
    );
  }
  if (current === 'account') {
    return (
      <Card variant="subtle">
        <CardContent className="flex items-center justify-between gap-4">
          <span className="min-w-0 truncate text-sm text-neutral-12">sam@example.com</span>
          <Button variant="outline" size="sm">
            Sign out
          </Button>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card variant="subtle">
      <CardContent className="text-sm text-neutral-11">Controls for this section.</CardContent>
    </Card>
  );
}

/** A section open. At 375 it is a screen with a way back; at desktop the nav sits beside it. */
export function Default() {
  const { current, setCurrent, PreviewLink } = useSection('notifications');
  return (
    <SettingsLayout
      sections={SECTIONS}
      current={current}
      linkComponent={PreviewLink}
      onSelectDefault={setCurrent}
    >
      <Pane current={current} />
    </SettingsLayout>
  );
}

const GROUPED = [
  {
    id: 'defaults',
    title: 'Defaults',
    icon: Bell,
    description: 'Model, auto-archive, views',
    group: 'Chat',
  },
  { id: 'appearance', title: 'Appearance', icon: Palette, description: 'Theme', group: 'You' },
  { id: 'security', title: 'Security', icon: ShieldCheck, description: 'Passkeys', group: 'You' },
  { id: 'account', title: 'Account', icon: User, description: 'Email, sign out', group: 'You' },
];

/** Groups and descriptions, on the bare path. At 375 a setting can be found by its name. */
export function Grouped() {
  const { current, setCurrent, PreviewLink } = useSection(null);
  return (
    <SettingsLayout
      sections={GROUPED}
      current={current}
      linkComponent={PreviewLink}
      onSelectDefault={setCurrent}
    >
      <Pane current={current} />
    </SettingsLayout>
  );
}

/** A section that does not exist: `notFound` takes the pane, under the way back. */
export function NotFound() {
  const { current, setCurrent, PreviewLink } = useSection('billing');
  return (
    <SettingsLayout
      sections={SECTIONS}
      current={current}
      linkComponent={PreviewLink}
      onSelectDefault={setCurrent}
      notFound={<EmptyState variant="outline" title="No such settings page" />}
    >
      <Pane current={current} />
    </SettingsLayout>
  );
}

/** The bare path. At 375 this is the index; at desktop it moves on to the first section. */
export function Index() {
  const { current, setCurrent, PreviewLink } = useSection(null);
  return (
    <SettingsLayout
      sections={SECTIONS}
      current={current}
      linkComponent={PreviewLink}
      onSelectDefault={setCurrent}
    >
      <Pane current={current} />
    </SettingsLayout>
  );
}

/**
 * With `renderSection`: at 375 the settings are one page, every section under
 * its heading, so a phone opens on settings rather than on a list of them. At
 * desktop it is the side nav and the open section, as in Default.
 */
export function Stacked() {
  const { current, setCurrent, PreviewLink } = useSection(null);
  return (
    <SettingsLayout
      sections={SECTIONS}
      current={current}
      linkComponent={PreviewLink}
      onSelectDefault={setCurrent}
      renderSection={(id) => <Pane current={id} />}
    >
      <Pane current={current} />
    </SettingsLayout>
  );
}
