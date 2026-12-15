/**
 * Tests for DisclosureCard
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Brain } from 'lucide-react';
import { DisclosureCard } from '../src/components/DisclosureCard';
import { Badge } from '../src/components/Badge';

describe('DisclosureCard', () => {
  it('is closed by default, with its preview showing and its content not mounted', () => {
    render(
      <DisclosureCard label="Reasoning" icon={Brain} preview="First, read the question.">
        <p>The whole of it.</p>
      </DisclosureCard>
    );
    const trigger = screen.getByRole('button', { name: 'Reasoning' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('disclosure-preview')).toHaveTextContent('First, read the question.');
    expect(screen.queryByText('The whole of it.')).not.toBeInTheDocument();
  });

  it('opens on a click, and the preview hides while open', async () => {
    const user = userEvent.setup();
    render(
      <DisclosureCard label="Ran JavaScript" preview="console.log(1)" previewMono>
        <p>Code and output</p>
      </DisclosureCard>
    );
    await user.click(screen.getByRole('button', { name: 'Ran JavaScript' }));
    await waitFor(() => expect(screen.getByText('Code and output')).toBeVisible());
    const preview = screen.getByTestId('disclosure-preview');
    expect(preview).toHaveClass('font-mono', 'group-data-[panel-open]:hidden');
  });

  it('names the trigger with the badge but not the preview', () => {
    render(
      <DisclosureCard
        label="Ran 3 tools"
        badge={<Badge size="sm">1 error output</Badge>}
        preview="fetch()"
      >
        <p>Runs</p>
      </DisclosureCard>
    );
    expect(screen.getByRole('button', { name: 'Ran 3 tools 1 error output' })).toBeInTheDocument();
  });

  it('draws no preview for an empty one', () => {
    render(
      <DisclosureCard label="Tool result" preview="">
        <p>Output</p>
      </DisclosureCard>
    );
    expect(screen.queryByTestId('disclosure-preview')).toBeNull();
  });

  it('indents the preview to the label: past the icon when there is one', () => {
    const { rerender } = render(
      <DisclosureCard label="Steps" icon={Brain} preview="latest">
        <p>Steps</p>
      </DisclosureCard>
    );
    expect(screen.getByTestId('disclosure-preview')).toHaveClass('ps-12');
    rerender(
      <DisclosureCard label="Steps" preview="latest">
        <p>Steps</p>
      </DisclosureCard>
    );
    expect(screen.getByTestId('disclosure-preview')).toHaveClass('ps-6');
  });

  it('draws a box unless nested', () => {
    const { container, rerender } = render(
      <DisclosureCard label="Run">
        <p>Body</p>
      </DisclosureCard>
    );
    expect(container.firstElementChild).toHaveClass('border', 'rounded-surface');
    rerender(
      <DisclosureCard label="Run" nested>
        <p>Body</p>
      </DisclosureCard>
    );
    // No box, and no padding of its own: the card it sits in frames it.
    expect(container.firstElementChild?.className).toBe('min-w-0');
  });

  it('can be controlled', async () => {
    const user = userEvent.setup();
    const seen: boolean[] = [];
    render(
      <DisclosureCard label="Files" open={false} onOpenChange={(open) => seen.push(open)}>
        <p>Listed</p>
      </DisclosureCard>
    );
    await user.click(screen.getByRole('button', { name: 'Files' }));
    expect(seen).toEqual([true]);
    expect(screen.queryByText('Listed')).not.toBeInTheDocument();
  });
});
