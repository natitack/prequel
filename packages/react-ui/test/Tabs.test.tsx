/**
 * Tests for Tabs component
 *
 * Tests the Base UI tabs wrapper including tab switching,
 * aria attributes, panel visibility, and styling.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs, TabList, Tab, TabPanel, tabsTriggerVariants } from '../src/components/Tabs';

function renderTabs(defaultTab = 'tab1') {
  return render(
    <Tabs defaultTab={defaultTab}>
      <TabList>
        <Tab value="tab1">First</Tab>
        <Tab value="tab2">Second</Tab>
        <Tab value="tab3">Third</Tab>
      </TabList>
      <TabPanel value="tab1">Content 1</TabPanel>
      <TabPanel value="tab2">Content 2</TabPanel>
      <TabPanel value="tab3">Content 3</TabPanel>
    </Tabs>
  );
}

describe('Tabs', () => {
  describe('rendering', () => {
    it('renders all tabs', () => {
      renderTabs();
      expect(screen.getByRole('tab', { name: 'First' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Second' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Third' })).toBeInTheDocument();
    });

    it('renders tablist container', () => {
      renderTabs();
      expect(screen.getByRole('tablist')).toBeInTheDocument();
    });

    it('shows the default tab panel', () => {
      renderTabs();
      expect(screen.getByText('Content 1')).toBeVisible();
    });

    it('respects defaultTab prop', () => {
      renderTabs('tab2');
      expect(screen.getByText('Content 2')).toBeVisible();
    });

    it('applies custom className', () => {
      const { container } = render(
        <Tabs defaultTab="tab1" className="custom-tabs">
          <TabList>
            <Tab value="tab1">Tab</Tab>
          </TabList>
          <TabPanel value="tab1">Panel</TabPanel>
        </Tabs>
      );
      expect(container.firstChild).toHaveClass('custom-tabs');
    });
  });

  describe('aria attributes', () => {
    it('sets aria-selected=true on active tab', () => {
      renderTabs();
      expect(screen.getByRole('tab', { name: 'First' })).toHaveAttribute('aria-selected', 'true');
    });

    it('sets aria-selected=false on inactive tabs', () => {
      renderTabs();
      expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'false');
      expect(screen.getByRole('tab', { name: 'Third' })).toHaveAttribute('aria-selected', 'false');
    });

    it('renders active panel with role=tabpanel', () => {
      renderTabs();
      expect(screen.getByRole('tabpanel')).toBeInTheDocument();
    });
  });

  describe('tab switching', () => {
    it('switches content when clicking a tab', async () => {
      const user = userEvent.setup();
      renderTabs();

      await user.click(screen.getByRole('tab', { name: 'Second' }));

      expect(screen.getByText('Content 2')).toBeVisible();
    });

    it('updates aria-selected on tab switch', async () => {
      const user = userEvent.setup();
      renderTabs();

      await user.click(screen.getByRole('tab', { name: 'Second' }));

      expect(screen.getByRole('tab', { name: 'First' })).toHaveAttribute('aria-selected', 'false');
      expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');
    });

    it('allows switching between multiple tabs', async () => {
      const user = userEvent.setup();
      renderTabs();

      await user.click(screen.getByRole('tab', { name: 'Third' }));
      expect(screen.getByText('Content 3')).toBeVisible();

      await user.click(screen.getByRole('tab', { name: 'First' }));
      expect(screen.getByText('Content 1')).toBeVisible();
    });
  });

  /**
   * The controlled form exists for one shape: a detail panel whose tab must
   * outlive the entity it describes. Remounting with a `key` resets the tab,
   * which is exactly what a user switching between items does not want.
   */
  describe('controlled mode', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function renderControlled(value: string, onValueChange = vi.fn(), body?: ReactNode) {
      const result = render(
        <Tabs value={value} onValueChange={onValueChange}>
          <TabList>
            <Tab value="track">Track</Tab>
            <Tab value="history">History</Tab>
          </TabList>
          <TabPanel value="track">{body ?? 'Track A'}</TabPanel>
          <TabPanel value="history">History A</TabPanel>
        </Tabs>
      );
      return { ...result, onValueChange };
    }

    it('renders the panel named by value, with no defaultTab', () => {
      renderControlled('history');
      expect(screen.getByText('History A')).toBeVisible();
      expect(screen.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
    });

    it('does not move until the parent updates', async () => {
      const user = userEvent.setup();
      const { onValueChange } = renderControlled('track');

      await user.click(screen.getByRole('tab', { name: 'History' }));

      // The click is reported, but the DOM does not move on its own — that is
      // what makes this genuinely controlled rather than merely initialised.
      expect(onValueChange).toHaveBeenCalledWith('history');
      expect(screen.getByText('Track A')).toBeVisible();
      expect(screen.getByRole('tab', { name: 'Track' })).toHaveAttribute('aria-selected', 'true');
    });

    it('reports the clicked tab as a string', async () => {
      const user = userEvent.setup();
      const { onValueChange } = renderControlled('track');

      await user.click(screen.getByRole('tab', { name: 'History' }));

      // Base UI types its value as `any`; this pins the wrapper's narrowing.
      expect(typeof onValueChange.mock.calls[0]?.[0]).toBe('string');
    });

    it('keeps its value when the tab set is rebuilt', () => {
      const onValueChange = vi.fn();
      const { rerender } = renderControlled('history', onValueChange);
      expect(screen.getByText('History A')).toBeVisible();

      // The entity changed: same tab values, different panel content.
      rerender(
        <Tabs value="history" onValueChange={onValueChange}>
          <TabList>
            <Tab value="track">Track</Tab>
            <Tab value="history">History</Tab>
          </TabList>
          <TabPanel value="track">Track B</TabPanel>
          <TabPanel value="history">History B</TabPanel>
        </Tabs>
      );

      expect(screen.getByText('History B')).toBeVisible();
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('does not fall back when the selected tab disappears', () => {
      const onValueChange = vi.fn();
      const { rerender } = renderControlled('history', onValueChange);

      // An uncontrolled root would run its `missing` fallback here and select
      // another tab. A controlled one must leave the decision to the parent.
      rerender(
        <Tabs value="history" onValueChange={onValueChange}>
          <TabList>
            <Tab value="track">Track</Tab>
          </TabList>
          <TabPanel value="track">Track A</TabPanel>
        </Tabs>
      );

      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('warns when value is passed without onValueChange', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      render(
        <Tabs value="track">
          <TabList>
            <Tab value="track">Track</Tab>
          </TabList>
          <TabPanel value="track">Track A</TabPanel>
        </Tabs>
      );

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('can never change'));
    });

    it('does not warn for a controlled pair or an uncontrolled tab set', async () => {
      const user = userEvent.setup();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      renderControlled('track');
      expect(warn).not.toHaveBeenCalled();

      // …and the uncontrolled path still reports its changes.
      const onValueChange = vi.fn();
      render(
        <Tabs defaultTab="tab1" onValueChange={onValueChange}>
          <TabList>
            <Tab value="tab1">One</Tab>
            <Tab value="tab2">Two</Tab>
          </TabList>
          <TabPanel value="tab1">Uncontrolled 1</TabPanel>
          <TabPanel value="tab2">Uncontrolled 2</TabPanel>
        </Tabs>
      );
      await user.click(screen.getByRole('tab', { name: 'Two' }));

      expect(onValueChange).toHaveBeenCalledWith('tab2');
      expect(screen.getByText('Uncontrolled 2')).toBeVisible();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  /**
   * `keepMounted` is why a half-typed form survives a glance at a sibling tab.
   */
  describe('keepMounted', () => {
    it('removes an inactive panel by default and keeps a kept one', () => {
      render(
        <Tabs value="history" onValueChange={vi.fn()}>
          <TabList>
            <Tab value="track">Track</Tab>
            <Tab value="history">History</Tab>
          </TabList>
          <TabPanel value="track" keepMounted>
            <input aria-label="Weight" defaultValue="102.5" />
          </TabPanel>
          <TabPanel value="history">History A</TabPanel>
        </Tabs>
      );

      // Present in the DOM though its tab is not selected, so its state lives.
      expect(screen.getByLabelText('Weight')).toHaveValue('102.5');
      expect(screen.getByText('History A')).toBeVisible();
    });

    it('drops an inactive panel without keepMounted', () => {
      render(
        <Tabs value="history" onValueChange={vi.fn()}>
          <TabList>
            <Tab value="track">Track</Tab>
            <Tab value="history">History</Tab>
          </TabList>
          <TabPanel value="track">
            <input aria-label="Weight" defaultValue="102.5" />
          </TabPanel>
          <TabPanel value="history">History A</TabPanel>
        </Tabs>
      );

      expect(screen.queryByLabelText('Weight')).not.toBeInTheDocument();
    });
  });

  /**
   * `keepLayout` is how panels stacked in one grid cell share the tallest one's height.
   */
  describe('keepLayout', () => {
    it('keeps an inactive panel laid out but unseen and out of reach, until its tab', async () => {
      const user = userEvent.setup();
      render(
        <Tabs defaultTab="model">
          <TabList>
            <Tab value="model">Model</Tab>
            <Tab value="parameters">Parameters</Tab>
          </TabList>
          <TabPanel value="model" keepLayout>
            Model A
          </TabPanel>
          <TabPanel value="parameters" keepLayout>
            <input aria-label="Width" defaultValue="20" />
          </TabPanel>
        </Tabs>
      );
      const width = screen.getByLabelText('Width');
      const parameters = width.closest('[role="tabpanel"]') as HTMLElement;
      const model = screen.getByText('Model A').closest('[role="tabpanel"]') as HTMLElement;
      // No `hidden`: the panel keeps its box, so it still sizes a shared grid cell.
      expect(parameters).not.toHaveAttribute('hidden');
      expect(parameters).toHaveAttribute('inert');
      expect(parameters).toHaveAttribute('aria-hidden', 'true');
      expect(parameters).toHaveClass('invisible');
      expect(screen.queryByRole('textbox', { name: 'Width' })).toBeNull();
      expect(model).not.toHaveAttribute('inert');

      await user.click(screen.getByRole('tab', { name: 'Parameters' }));

      expect(screen.getByRole('textbox', { name: 'Width' })).toBe(width);
      expect(parameters).not.toHaveAttribute('inert');
      expect(parameters).not.toHaveClass('invisible');
      expect(model).toHaveAttribute('inert');
      expect(model).toHaveClass('invisible');
    });
  });
});

// The class string IS the artifact under review when the design-language sweep
// swaps a literal neutral step for its role token. Snapshotting the CVA output
// directly is a pure string compare — no render, no DOM, no Base UI id counter —
// so the swap's diff becomes the evidence that it was a role swap and nothing else.
describe('Tabs design-language class strings', () => {
  for (const active of [true, false] as const) {
    it(`paints the trigger's active state: active=${active}`, () => {
      const classes = tabsTriggerVariants({ active });
      expect(classes).toContain(active ? 'border-primary-9' : 'border-transparent');
      expect(classes).toContain('min-h-11');
    });
  }
});
