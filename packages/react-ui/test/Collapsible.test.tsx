/**
 * Tests for Collapsible component
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Collapsible } from '../src/components/Collapsible';

describe('Collapsible', () => {
  it('renders trigger', () => {
    render(
      <Collapsible>
        <Collapsible.Trigger>Show more</Collapsible.Trigger>
        <Collapsible.Content>Hidden content</Collapsible.Content>
      </Collapsible>
    );
    expect(screen.getByRole('button', { name: 'Show more' })).toBeInTheDocument();
  });

  it('hides content by default', () => {
    render(
      <Collapsible>
        <Collapsible.Trigger>Show more</Collapsible.Trigger>
        <Collapsible.Content>Hidden content</Collapsible.Content>
      </Collapsible>
    );
    // Base UI unmounts the panel when closed
    expect(screen.queryByText('Hidden content')).not.toBeInTheDocument();
  });

  it('shows content when defaultOpen is true', () => {
    render(
      <Collapsible defaultOpen>
        <Collapsible.Trigger>Show more</Collapsible.Trigger>
        <Collapsible.Content>Visible content</Collapsible.Content>
      </Collapsible>
    );
    expect(screen.getByText('Visible content')).toBeVisible();
  });

  it('toggles content on trigger click', async () => {
    const user = userEvent.setup();
    render(
      <Collapsible>
        <Collapsible.Trigger>Toggle</Collapsible.Trigger>
        <Collapsible.Content>Content</Collapsible.Content>
      </Collapsible>
    );

    // Open
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await waitFor(() => {
      expect(screen.getByText('Content')).toBeVisible();
    });

    // Close
    await user.click(screen.getByRole('button', { name: 'Toggle' }));
    await waitFor(() => {
      expect(screen.queryByText('Content')).not.toBeInTheDocument();
    });
  });

  it('applies the CSS-driven height-transition contract to the open panel', () => {
    render(
      <Collapsible defaultOpen>
        <Collapsible.Trigger>Toggle</Collapsible.Trigger>
        <Collapsible.Content>Body</Collapsible.Content>
      </Collapsible>
    );
    // Base UI resolves the panel height into `--collapsible-panel-height`; the
    // transition + data-[starting/ending-style] arms animate open/close.
    const panel = screen.getByText('Body').closest('.overflow-hidden');
    expect(panel).not.toBeNull();
    expect(panel).toHaveClass('transition-[height]', 'h-[var(--collapsible-panel-height)]');
  });

  it('leads with a chevron that the open state turns, when asked for one', async () => {
    const user = userEvent.setup();
    render(
      <Collapsible>
        <Collapsible.Trigger chevron>Archived</Collapsible.Trigger>
        <Collapsible.Content>Rows</Collapsible.Content>
      </Collapsible>
    );
    const trigger = screen.getByRole('button', { name: 'Archived' });
    expect(trigger).toHaveClass('group');
    const chevron = trigger.querySelector('svg');
    expect(chevron).toHaveAttribute('aria-hidden', 'true');
    expect(chevron).toHaveClass('group-data-[panel-open]:rotate-90');
    await user.click(trigger);
    await waitFor(() => expect(trigger).toHaveAttribute('data-panel-open'));
  });

  it('draws no chevron by default', () => {
    render(
      <Collapsible>
        <Collapsible.Trigger>Plain</Collapsible.Trigger>
        <Collapsible.Content>Body</Collapsible.Content>
      </Collapsible>
    );
    const trigger = screen.getByRole('button', { name: 'Plain' });
    expect(trigger.querySelector('svg')).toBeNull();
    expect(trigger).not.toHaveClass('group');
  });
});
