/**
 * Tests for `Combobox`. `matchMedia` reports `false`, so the default is the sheet branch.
 */
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Combobox,
  comboboxItemVariants,
  comboboxPopupVariants,
  comboboxToolbarVariants,
  comboboxFooterVariants,
  type ComboboxProps,
} from '../src/components/Combobox';
import { Z_LISTBOX } from '../src/lib/z-index';
import { installMatchMedia, installPortalRoot } from '../src/test-setup';
import { describeOverlay } from './overlay';

interface Model {
  id: string;
  name: string;
}

const MODELS: Model[] = [
  { id: 'anthropic/haiku', name: 'Haiku' },
  { id: 'anthropic/sonnet', name: 'Sonnet' },
  { id: 'openai/mini', name: 'Mini' },
  { id: 'google/flash', name: 'Flash' },
];

function combobox(props: Partial<ComboboxProps<Model>> = {}) {
  return (
    <Combobox
      label="Model"
      items={MODELS}
      value={null}
      onValueChange={() => {}}
      itemToString={(model) => model.name}
      itemToKey={(model) => model.id}
      {...props}
    />
  );
}

const renderCombobox = (props: Partial<ComboboxProps<Model>> = {}) => render(combobox(props));

const trigger = () => screen.getByRole('combobox', { name: 'Model' });
const search = () => screen.findByRole('combobox', { name: 'Search Model' });
const optionNames = () => screen.getAllByRole('option').map((el) => el.textContent);

describe('Combobox', () => {
  installPortalRoot();

  describe('trigger', () => {
    it('is a button named by label', () => {
      renderCombobox();
      expect(trigger().tagName).toBe('BUTTON');
      expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    });

    it('shows the placeholder with no value, and the item text with one', () => {
      const { rerender } = renderCombobox({ placeholder: 'Pick a model' });
      expect(trigger()).toHaveTextContent('Pick a model');

      rerender(
        <Combobox
          label="Model"
          items={MODELS}
          value={MODELS[1]}
          onValueChange={() => {}}
          itemToString={(model) => model.name}
          itemToKey={(model) => model.id}
        />
      );
      expect(trigger()).toHaveTextContent('Sonnet');
    });

    it('renders the trigger through renderValue when given', () => {
      renderCombobox({
        value: MODELS[0],
        renderValue: (model) => <span>{model ? `Using ${model.id}` : 'None'}</span>,
      });
      expect(trigger()).toHaveTextContent('Using anthropic/haiku');
    });

    it('carries the SelectTrigger scale and triggerClassName', () => {
      renderCombobox({ scale: 'sm', triggerClassName: 'max-w-xs' });
      expect(trigger().className).toContain('md:min-h-8');
      expect(trigger().className).toContain('max-w-xs');
    });

    it('is a square chevron button with trigger="icon", still named by label', () => {
      renderCombobox({ trigger: 'icon', value: MODELS[1], triggerClassName: 'shrink-0' });
      expect(trigger()).toHaveTextContent('');
      expect(trigger().className).toContain('min-w-11');
      expect(trigger().className).toContain('md:min-w-8');
      expect(trigger().className).toContain('shrink-0');
      expect(trigger().querySelector('svg')).not.toBeNull();
    });

    it('is a chip showing the value with trigger="chip", still named by label', () => {
      renderCombobox({ trigger: 'chip', value: MODELS[1], triggerClassName: 'flex-1' });
      expect(trigger()).toHaveTextContent('Sonnet');
      expect(trigger().className).toContain('rounded-control');
      expect(trigger().className).toContain('md:min-h-8');
      expect(trigger().className).toContain('flex-1');
      expect(trigger().querySelector('svg')).not.toBeNull();
    });

    it('opens its list from a chip at md and up too', async () => {
      installMatchMedia(true);
      const user = userEvent.setup();
      renderCombobox({ trigger: 'chip', value: MODELS[0] });
      await user.click(trigger());
      expect(await search()).toBeInTheDocument();
      expect(trigger()).toHaveTextContent('Haiku');
    });

    it('leaves the search unfocused when a finger opens the popover, so no keyboard covers the list', async () => {
      // A tablet: the popover's width, opened by a tap.
      installMatchMedia(true);
      const user = userEvent.setup();
      renderCombobox();
      await user.pointer({ keys: '[TouchA]', target: trigger() });
      const input = await search();
      expect(input).not.toHaveFocus();
    });

    it('focuses the search in the sheet when a mouse opens it', async () => {
      // A narrow desktop window: the sheet's width, and a click.
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());
      await waitFor(async () => expect(await search()).toHaveFocus());
    });

    it('does not open when disabled', async () => {
      const user = userEvent.setup();
      renderCombobox({ disabled: true });
      expect(trigger()).toBeDisabled();
      await user.click(trigger());
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  describe('below md — the sheet presentation', () => {
    it('opens a dialog titled by label, holding the search input and every item', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());

      const dialog = await screen.findByRole('dialog', { name: 'Model' });
      expect(within(dialog).getByRole('listbox')).toBeInTheDocument();
      expect(optionNames()).toEqual(['Haiku', 'Sonnet', 'Mini', 'Flash']);
    });

    // A focused text field raises the phone keyboard over the list.
    it('leaves the search input unfocused after a touch open, focus still in the sheet', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.pointer({ keys: '[TouchA]', target: trigger() });

      const dialog = await screen.findByRole('dialog', { name: 'Model' });
      await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
      expect(await search()).not.toHaveFocus();
    });

    it('focuses the search input after a keyboard open', async () => {
      const user = userEvent.setup();
      renderCombobox();
      trigger().focus();
      await user.keyboard('{Enter}');

      await waitFor(async () => expect(await search()).toHaveFocus());
    });

    it('selects an item, reports it and closes', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      renderCombobox({ onValueChange });
      await user.click(trigger());
      await user.click(await screen.findByRole('option', { name: 'Mini' }));

      expect(onValueChange).toHaveBeenCalledWith(MODELS[2]);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('filters as the user types, and clears the query on close', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());
      await user.type(await search(), 'SON');
      await waitFor(() => expect(optionNames()).toEqual(['Sonnet']));

      await user.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      await user.click(trigger());
      expect(await search()).toHaveValue('');
      expect(optionNames()).toHaveLength(4);
    });

    it('closes on Escape', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      renderCombobox({ onOpenChange });
      await user.click(trigger());
      await search();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(onOpenChange).toHaveBeenLastCalledWith(false));
      await waitFor(() => expect(trigger()).toHaveFocus());
    });

    it('marks the trigger expanded while the sheet is open', async () => {
      const user = userEvent.setup();
      renderCombobox();
      expect(trigger()).toHaveAttribute('aria-haspopup', 'dialog');
      await user.click(trigger());
      await screen.findByRole('dialog', { name: 'Model' });
      expect(screen.getByRole('combobox', { name: 'Model', hidden: true })).toHaveAttribute(
        'aria-expanded',
        'true'
      );
    });

    it('selects with the keyboard', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      renderCombobox({ onValueChange });
      await user.click(trigger());
      await user.type(await search(), 'fla');
      await waitFor(() => expect(optionNames()).toEqual(['Flash']));
      await user.keyboard('{Enter}');
      expect(onValueChange).toHaveBeenCalledWith(MODELS[3]);
    });
  });

  describe('at md — the popover presentation', () => {
    beforeEach(() => {
      installMatchMedia(true);
    });

    describeOverlay({
      render: () => combobox(),
      open: async (user) => {
        await user.click(trigger());
      },
      popup: () => document.querySelector('[data-combobox-popup]')?.parentElement ?? null,
      zIndex: Z_LISTBOX,
    });

    it('opens a listbox, not a modal sheet', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());

      await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
      expect(trigger()).toHaveAttribute('aria-expanded', 'true');
      expect(document.querySelector('[data-bottomsheet]')).toBeNull();
    });

    it('keeps an icon trigger as a combobox that opens the list', async () => {
      const user = userEvent.setup();
      renderCombobox({ trigger: 'icon', align: 'end' });
      expect(trigger().className).toContain('min-w-11');
      await user.click(trigger());
      await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    });

    it('focuses the search input on open', async () => {
      const user = userEvent.setup();
      renderCombobox({ searchPlaceholder: 'Search models…' });
      await user.click(trigger());
      const input = await search();
      expect(input).toHaveAttribute('placeholder', 'Search models…');
      await waitFor(() => expect(input).toHaveFocus());
    });

    it('clears the search, not the value, from its own clear button', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      renderCombobox({ value: MODELS[1], onValueChange });
      await user.click(trigger());
      const input = await search();
      expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();

      await user.type(input, 'hai');
      await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
      await user.click(screen.getByRole('button', { name: 'Clear search' }));

      expect(input).toHaveValue('');
      expect(input).toHaveFocus();
      await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(MODELS.length));
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('marks the selected row with aria-selected and a check', async () => {
      const user = userEvent.setup();
      renderCombobox({ value: MODELS[1] });
      await user.click(trigger());

      const selected = await screen.findByRole('option', { name: 'Sonnet' });
      expect(selected).toHaveAttribute('aria-selected', 'true');
      expect(selected.querySelector('svg')).not.toBeNull();
      const other = screen.getByRole('option', { name: 'Haiku' });
      expect(other).toHaveAttribute('aria-selected', 'false');
      expect(other.querySelector('svg')).toBeNull();
    });

    it('matches the value by key, not by reference', async () => {
      const user = userEvent.setup();
      renderCombobox({ value: { ...MODELS[3] } });
      await user.click(trigger());
      expect(await screen.findByRole('option', { name: 'Flash' })).toHaveAttribute(
        'aria-selected',
        'true'
      );
    });

    it('selects with the keyboard: arrows move, Enter commits', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      renderCombobox({ onValueChange });
      await user.click(trigger());
      const input = await search();
      await waitFor(() => expect(input).toHaveFocus());

      await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
      expect(onValueChange).toHaveBeenCalledWith(MODELS[1]);
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    });

    it('commits the first match on Enter after typing', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      renderCombobox({ onValueChange });
      await user.click(trigger());
      await user.type(await search(), 'fla');
      await waitFor(() => expect(optionNames()).toEqual(['Flash']));
      await user.keyboard('{Enter}');
      expect(onValueChange).toHaveBeenCalledWith(MODELS[3]);
    });

    it('closes on Escape and returns focus to the trigger', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());
      const input = await search();
      await waitFor(() => expect(input).toHaveFocus());

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      await waitFor(() => expect(trigger()).toHaveFocus());
    });

    it('clears the query on close', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());
      await user.type(await search(), 'mini');
      await waitFor(() => expect(optionNames()).toEqual(['Mini']));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());

      await user.click(trigger());
      expect(await search()).toHaveValue('');
      expect(optionNames()).toHaveLength(4);
    });

    it('shows emptyMessage when nothing matches', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());
      await user.type(await search(), 'zzz');
      await waitFor(() => expect(screen.getByText('No matches')).toBeInTheDocument());
      expect(screen.queryAllByRole('option')).toHaveLength(0);
    });

    it('takes a custom emptyMessage', async () => {
      const user = userEvent.setup();
      renderCombobox({ emptyMessage: 'No model by that name' });
      await user.click(trigger());
      await user.type(await search(), 'zzz');
      await waitFor(() => expect(screen.getByText('No model by that name')).toBeInTheDocument());
    });

    it('hands a custom filter the items and the query, and keeps its order', async () => {
      const user = userEvent.setup();
      const filter = vi.fn((items: Model[], query: string) =>
        items.filter((model) => model.id.includes(query)).reverse()
      );
      renderCombobox({ filter });
      await user.click(trigger());
      // An empty query never reaches the filter: every item shows.
      await waitFor(() => expect(optionNames()).toHaveLength(4));
      expect(filter).not.toHaveBeenCalled();

      await user.type(await search(), 'anthropic');
      await waitFor(() => expect(optionNames()).toEqual(['Sonnet', 'Haiku']));
      expect(filter).toHaveBeenLastCalledWith(MODELS, 'anthropic');
    });

    it('renders rows through renderItem with the query and selection', async () => {
      const user = userEvent.setup();
      renderCombobox({
        value: MODELS[0],
        renderItem: (model, { query, selected }) => (
          <span>
            {model.id}|{query}|{selected ? 'on' : 'off'}
          </span>
        ),
      });
      await user.click(trigger());
      await user.type(await search(), 'hai');
      await waitFor(() => expect(optionNames()).toEqual(['anthropic/haiku|hai|on']));
    });

    it('opens from the keyboard with ArrowDown', async () => {
      const user = userEvent.setup();
      renderCombobox();
      trigger().focus();
      await user.keyboard('{ArrowDown}');
      await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    });
  });

  describe('toolbar', () => {
    /** A toolbar whose one toggle keeps only the Anthropic models. */
    function Filtered() {
      const [only, setOnly] = useState(false);
      return (
        <Combobox
          label="Model"
          items={only ? MODELS.filter((model) => model.id.startsWith('anthropic/')) : MODELS}
          value={null}
          onValueChange={() => {}}
          itemToString={(model) => model.name}
          itemToKey={(model) => model.id}
          toolbar={
            <button type="button" aria-pressed={only} onClick={() => setOnly(!only)}>
              Anthropic
            </button>
          }
        />
      );
    }

    it.each([
      ['the sheet', false],
      ['the popover', true],
    ])('sits between search and list in %s, and narrows what it lists', async (_, wide) => {
      installMatchMedia(wide);
      const user = userEvent.setup();
      render(<Filtered />);
      await user.click(trigger());
      await screen.findByRole('listbox');
      expect(optionNames()).toEqual(['Haiku', 'Sonnet', 'Mini', 'Flash']);

      const toggle = screen.getByRole('button', { name: 'Anthropic' });
      const input = await search();
      // The search field comes first, then the toolbar, then the list.
      expect(input.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(
        toggle.compareDocumentPosition(screen.getByRole('listbox')) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      await user.click(toggle);
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      await waitFor(() => expect(optionNames()).toEqual(['Haiku', 'Sonnet']));
    });

    it('renders nothing extra without one', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());
      await screen.findByRole('listbox');
      expect(document.querySelector('[data-combobox-toolbar]')).toBeNull();
    });
  });

  describe('footer', () => {
    const footer = <a href="#model">About Haiku</a>;
    const footerRow = () => document.querySelector('[data-combobox-footer]') as HTMLElement;

    // It is about the selected item, which an empty query does not change. It sits after the
    // list and after the empty message.
    it.each([
      ['the sheet', false],
      ['the popover', true],
    ])('comes after the list in %s', async (_, wide) => {
      installMatchMedia(wide);
      const user = userEvent.setup();
      renderCombobox({ value: MODELS[0], footer });
      await user.click(trigger());

      const list = await screen.findByRole('listbox');
      const link = screen.getByRole('link', { name: 'About Haiku' });
      expect(list.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(footerRow()).toHaveClass('border-t');
      expect(footerRow().contains(link)).toBe(true);
    });

    it('stays inside the sheet panel, where the sheet can reach it', async () => {
      const user = userEvent.setup();
      renderCombobox({ value: MODELS[0], footer });
      await user.click(trigger());

      const dialog = await screen.findByRole('dialog', { name: 'Model' });
      const link = within(dialog).getByRole('link', { name: 'About Haiku' });
      link.focus();
      expect(link).toHaveFocus();
    });

    // Tab must not dismiss the popup on its way to the footer, or the last stop
    // in the panel is unreachable by keyboard.
    it('is the next Tab stop from the search input in the popover', async () => {
      installMatchMedia(true);
      const user = userEvent.setup();
      renderCombobox({ value: MODELS[0], footer });
      await user.click(trigger());
      const input = await search();
      await waitFor(() => expect(input).toHaveFocus());

      await user.tab();
      expect(screen.getByRole('link', { name: 'About Haiku' })).toHaveFocus();
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    it('survives a list with nothing in it, beside the empty message', async () => {
      const user = userEvent.setup();
      renderCombobox({ items: [], value: null, footer, emptyMessage: 'No models' });
      await user.click(trigger());

      await screen.findByText('No models');
      expect(screen.getByRole('link', { name: 'About Haiku' })).toBeInTheDocument();
    });

    it('renders nothing extra without one', async () => {
      const user = userEvent.setup();
      renderCombobox();
      await user.click(trigger());
      await screen.findByRole('listbox');
      expect(footerRow()).toBeNull();
      // The sheet's own top edge is the only rule.
      expect(document.querySelector('.border-t:not([data-bottomsheet])')).toBeNull();
    });
  });

  describe('open state', () => {
    it('opens on first render with defaultOpen', async () => {
      renderCombobox({ defaultOpen: true });
      expect(await screen.findByRole('listbox')).toBeInTheDocument();
    });

    it('stays closed when controlled closed, and still reports the request', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      renderCombobox({ open: false, onOpenChange });
      await user.click(trigger());
      expect(onOpenChange).toHaveBeenCalledWith(true);
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });

  describe('a row that cannot be picked', () => {
    it('is listed and disabled, and a click on it chooses nothing', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      renderCombobox({ onValueChange, isItemDisabled: (model) => model.id === 'openai/mini' });
      await user.click(trigger());
      const mini = await screen.findByRole('option', { name: 'Mini' });
      expect(mini).toHaveAttribute('aria-disabled', 'true');
      await user.click(mini);
      expect(onValueChange).not.toHaveBeenCalled();
      expect(screen.getByRole('option', { name: 'Haiku' })).not.toHaveAttribute(
        'aria-disabled',
        'true'
      );
    });
  });

  describe('where focus goes as it closes', () => {
    /** A field beside the picker, which the caller sends focus back to. */
    function WithField({ to }: { to: 'field' | 'trigger' }) {
      const [field, setField] = useState<HTMLInputElement | null>(null);
      return (
        <>
          <input aria-label="Note" ref={setField} />
          {combobox({ finalFocus: () => (to === 'field' ? field : null) })}
        </>
      );
    }

    it('goes where the caller says, from the sheet', async () => {
      const user = userEvent.setup();
      render(<WithField to="field" />);
      await user.click(trigger());
      await search();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note' })).toHaveFocus());
    });

    it('goes where the caller says, from the popover', async () => {
      installMatchMedia(true);
      const user = userEvent.setup();
      render(<WithField to="field" />);
      await user.click(trigger());
      await waitFor(async () => expect(await search()).toHaveFocus());
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note' })).toHaveFocus());
    });

    it('goes to the trigger when the caller names nothing', async () => {
      const user = userEvent.setup();
      render(<WithField to="trigger" />);
      await user.click(trigger());
      await search();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(trigger()).toHaveFocus());
    });
  });

  it('exports callable CVAs', () => {
    expect(comboboxPopupVariants()).toContain('rounded-window');
    expect(comboboxPopupVariants()).toContain('shadow-overlay');
    expect(comboboxItemVariants()).toContain('min-h-11');
    expect(comboboxToolbarVariants()).toContain('flex-wrap');
    // A finger reaches whatever is in the footer: WCAG 2.5.5 below `md`.
    expect(comboboxFooterVariants()).toContain('min-h-11');
    expect(comboboxFooterVariants()).toContain('md:min-h-0');
  });
});
