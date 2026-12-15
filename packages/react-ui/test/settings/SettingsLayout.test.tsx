import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { Palette, User } from 'lucide-react';
import { SettingsLayout, type SettingsLinkProps } from '../../src/settings';
import { installMatchMedia } from '../../src/test-setup';

const SECTIONS = [
  { id: 'appearance', title: 'Appearance', icon: Palette },
  { id: 'account', title: 'Account', icon: User },
];

function TestLink({ section, children, ...rest }: SettingsLinkProps) {
  return (
    <a href={section === null ? '/settings' : `/settings/${section}`} {...rest}>
      {children}
    </a>
  );
}

function renderLayout(current: string | null, onSelectDefault?: (id: string) => void) {
  return render(
    <SettingsLayout
      sections={SECTIONS}
      current={current}
      linkComponent={TestLink}
      onSelectDefault={onSelectDefault}
    >
      <p>Pane</p>
    </SettingsLayout>
  );
}

describe('SettingsLayout', () => {
  it('lists every section as a link in a named nav', () => {
    renderLayout(null);
    const nav = screen.getByRole('navigation', { name: 'Settings' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Appearance', 'Account']);
    expect(links[1]).toHaveAttribute('href', '/settings/account');
  });

  it('renders no pane on the bare path', () => {
    renderLayout(null);
    expect(screen.queryByText('Pane')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('shows the open section under its own heading, with a way back', () => {
    renderLayout('account');
    const pane = screen.getByRole('region', { name: 'Account' });
    expect(within(pane).getByRole('heading', { level: 2, name: 'Account' })).toBeInTheDocument();
    expect(within(pane).getByText('Pane')).toBeInTheDocument();
    expect(within(pane).getByRole('link', { name: 'All settings' })).toHaveAttribute(
      'href',
      '/settings'
    );
  });

  it('names the way back by where it goes, and takes another name', () => {
    render(
      <SettingsLayout
        sections={SECTIONS}
        current="account"
        linkComponent={TestLink}
        label="Preferences"
        backLabel="All preferences"
      >
        <p>Pane</p>
      </SettingsLayout>
    );
    expect(screen.getByRole('navigation', { name: 'Preferences', hidden: true })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All preferences' })).toHaveTextContent(
      'All preferences'
    );
  });

  it('marks the open section as the current page', () => {
    renderLayout('account');
    const nav = screen.getByRole('navigation', { name: 'Settings', hidden: true });
    expect(within(nav).getByRole('link', { name: 'Account', hidden: true })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(nav).getByRole('link', { name: 'Appearance', hidden: true })).not.toHaveAttribute(
      'aria-current'
    );
  });

  describe('the index with descriptions and groups', () => {
    const DESCRIBED = [
      { id: 'tools', title: 'Tools', description: 'What new chats can use', group: 'Chat' },
      { id: 'usage', title: 'Usage', group: 'Chat' },
      { id: 'security', title: 'Security', description: 'Passkeys', group: 'You' },
    ];
    const renderDescribed = () =>
      render(
        <SettingsLayout sections={DESCRIBED} current={null} linkComponent={TestLink}>
          <p>Pane</p>
        </SettingsLayout>
      );

    it('says what a section holds below md, as part of its link', () => {
      installMatchMedia(false);
      renderDescribed();
      expect(screen.getByRole('link', { name: 'Security Passkeys' })).toBeInTheDocument();
    });

    it('leaves the side nav to section names at md and up', () => {
      installMatchMedia(true);
      renderDescribed();
      expect(screen.getByRole('link', { name: 'Security' })).toBeInTheDocument();
      expect(screen.queryByText('Passkeys')).not.toBeInTheDocument();
    });

    it('lists each run of a group under its label', () => {
      installMatchMedia(false);
      renderDescribed();
      const chat = screen.getByRole('list', { name: 'Chat' });
      expect(within(chat).getAllByRole('link')).toHaveLength(2);
      const you = screen.getByRole('list', { name: 'You' });
      expect(within(you).getByRole('link', { name: 'Security Passkeys' })).toBeInTheDocument();
    });

    it('draws no label for sections with no group', () => {
      installMatchMedia(false);
      renderLayout(null);
      expect(screen.getAllByRole('list')).toHaveLength(1);
      expect(screen.getByRole('list')).not.toHaveAccessibleName();
    });
  });

  it('is two screens below md: the index hides while a section is open', () => {
    renderLayout('account');
    expect(screen.getByRole('navigation', { hidden: true })).toHaveClass('hidden', 'md:block');
  });

  it('renders no pane for an unknown section, and keeps the index on screen', () => {
    renderLayout('nope');
    expect(screen.queryByText('Pane')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Settings' })).not.toHaveClass('hidden');
  });

  it('shows notFound in the pane for an unknown section, with a way back', () => {
    render(
      <SettingsLayout
        sections={SECTIONS}
        current="nope"
        linkComponent={TestLink}
        notFound={<p>No such section</p>}
      >
        <p>Pane</p>
      </SettingsLayout>
    );
    expect(screen.getByText('No such section')).toBeInTheDocument();
    expect(screen.queryByText('Pane')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { hidden: true })).toHaveClass('hidden', 'md:block');
    const back = screen.getByRole('link', { name: 'All settings' });
    expect(back).toHaveAttribute('href', '/settings');
    expect(back.parentElement).toContainElement(screen.getByText('No such section'));
  });

  it('keeps notFound out of the bare path and of a known section', () => {
    const notFound = <p>No such section</p>;
    const { rerender } = render(
      <SettingsLayout
        sections={SECTIONS}
        current={null}
        linkComponent={TestLink}
        notFound={notFound}
      >
        <p>Pane</p>
      </SettingsLayout>
    );
    expect(screen.queryByText('No such section')).not.toBeInTheDocument();
    rerender(
      <SettingsLayout
        sections={SECTIONS}
        current="account"
        linkComponent={TestLink}
        notFound={notFound}
      >
        <p>Pane</p>
      </SettingsLayout>
    );
    expect(screen.queryByText('No such section')).not.toBeInTheDocument();
    expect(screen.getByText('Pane')).toBeInTheDocument();
  });

  it('asks for the first section on the bare path at md and up', () => {
    installMatchMedia(true);
    const onSelectDefault = vi.fn();
    renderLayout(null, onSelectDefault);
    expect(onSelectDefault).toHaveBeenCalledWith('appearance');
  });

  it('leaves the index alone below md, and an open section at any width', () => {
    const onSelectDefault = vi.fn();
    renderLayout(null, onSelectDefault);
    installMatchMedia(true);
    renderLayout('account', onSelectDefault);
    expect(onSelectDefault).not.toHaveBeenCalled();
  });

  describe('with renderSection, below md', () => {
    const renderSection = (id: string) => <p>{`${id} content`}</p>;

    function renderStacked(current: string | null) {
      return render(
        <SettingsLayout
          sections={SECTIONS}
          current={current}
          linkComponent={TestLink}
          renderSection={renderSection}
          notFound={<p>No such page</p>}
        >
          <p>Pane</p>
        </SettingsLayout>
      );
    }

    it('is one page: every section under its own heading, in order, with no index', () => {
      renderStacked(null);
      const regions = screen.getAllByRole('region');
      expect(regions.map((region) => region.getAttribute('aria-labelledby') !== null)).toEqual([
        true,
        true,
      ]);
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
        'Appearance',
        'Account',
      ]);
      expect(within(regions[0]).getByText('appearance content')).toBeInTheDocument();
      expect(within(regions[1]).getByText('account content')).toBeInTheDocument();
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'All settings' })).not.toBeInTheDocument();
      expect(screen.queryByText('Pane')).not.toBeInTheDocument();
    });

    it('scrolls to the section the address names', () => {
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      renderStacked('account');
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('region', { name: 'Account' }));
    });

    it('still says an unknown section does not exist, under the way back', () => {
      renderStacked('nope');
      expect(screen.getByText('No such page')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'All settings' })).toHaveAttribute(
        'href',
        '/settings'
      );
      expect(screen.queryByText('appearance content')).not.toBeInTheDocument();
    });

    it('is the side nav and the one open section at md and up', () => {
      installMatchMedia(true);
      renderStacked('account');
      expect(screen.getByRole('navigation', { name: 'Settings' })).toBeInTheDocument();
      expect(screen.getByText('Pane')).toBeInTheDocument();
      expect(screen.queryByText('appearance content')).not.toBeInTheDocument();
    });
  });
});
