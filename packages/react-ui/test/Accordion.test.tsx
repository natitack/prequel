/**
 * Tests for Accordion component
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ownClasses } from './own-classes';
import { Accordion } from '../src/components/Accordion';

function Faq(props: Partial<React.ComponentProps<typeof Accordion>> = {}) {
  return (
    <Accordion {...props}>
      <Accordion.Item value="one">
        <Accordion.Trigger>First question</Accordion.Trigger>
        <Accordion.Panel>First answer</Accordion.Panel>
      </Accordion.Item>
      <Accordion.Item value="two">
        <Accordion.Trigger>Second question</Accordion.Trigger>
        <Accordion.Panel>Second answer</Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

const trigger = (name: string) => screen.getByRole('button', { name });

describe('Accordion', () => {
  it('renders every section closed, each under a heading with a button', () => {
    render(<Faq />);
    expect(screen.getAllByRole('heading')).toHaveLength(2);
    expect(trigger('First question')).toHaveAttribute('aria-expanded', 'false');
    expect(trigger('Second question')).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps a closed panel in the DOM, hidden until found', () => {
    render(<Faq />);
    const panel = screen.getByText('First answer').closest('[hidden]');
    expect(panel).toHaveAttribute('hidden', 'until-found');
  });

  it('opens the section named by defaultValue', () => {
    render(<Faq defaultValue={['two']} />);
    expect(trigger('Second question')).toHaveAttribute('aria-expanded', 'true');
    expect(trigger('First question')).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens a section on click, and closes the one that was open', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Faq defaultValue={['one']} onValueChange={onValueChange} />);
    await user.click(trigger('Second question'));
    await waitFor(() =>
      expect(trigger('Second question')).toHaveAttribute('aria-expanded', 'true')
    );
    expect(trigger('First question')).toHaveAttribute('aria-expanded', 'false');
    expect(onValueChange.mock.calls.at(-1)?.[0]).toEqual(['two']);
  });

  it('keeps several open with `multiple`', async () => {
    const user = userEvent.setup();
    render(<Faq multiple defaultValue={['one']} />);
    await user.click(trigger('Second question'));
    await waitFor(() =>
      expect(trigger('Second question')).toHaveAttribute('aria-expanded', 'true')
    );
    expect(trigger('First question')).toHaveAttribute('aria-expanded', 'true');
  });

  it('merges custom classes onto the root, an item, a trigger and a panel', () => {
    const { container } = render(
      <Accordion className="my-4" defaultValue={['one']}>
        <Accordion.Item value="one" className="px-2">
          <Accordion.Trigger className="text-base">Q</Accordion.Trigger>
          <Accordion.Panel className="text-neutral-12">A</Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass('my-4', 'divide-y');
    expect(root.firstElementChild).toHaveClass('px-2');
    expect(trigger('Q')).toHaveClass('text-base', 'min-h-11');
    expect(screen.getByText('A').parentElement).toHaveClass('text-neutral-12');
  });

  it('paints the root as the ruled accordion surface', () => {
    const { container } = render(<Faq defaultValue={['one']} />);
    const classes = ownClasses(container.firstElementChild as Element).join(' ');
    expect(classes).toContain('divide-y divide-border-structural');
    expect(classes).toContain('border-y border-border-structural');
    expect(classes).toContain('font-sans');
  });
});
