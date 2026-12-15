/**
 * Single-select searchable picker for a list too long for `Select`. Below `md` the root runs
 * `inline` and a `BottomSheet` owns the modal; above it a popover anchors to the trigger.
 */

import { type ReactNode, useContext, useMemo, useRef, useState } from 'react';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { Check, ChevronDown, X } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { BottomSheet } from './BottomSheet';
import { chipVariants } from './Chip';
import { buttonVariants } from './Button';
import { iconButtonVariants } from './IconButton';
import {
  SearchGlyph,
  searchFieldClearVariants,
  searchFieldInputVariants,
  searchFieldVariants,
} from './SearchField';
import { selectTriggerVariants, type SelectSize } from './Select';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { cn } from '../lib/cn';
import { FieldDescriptionContext } from '../lib/field-description';
import { Z_LISTBOX } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';

// The positioner carries the width: `min-w` keeps it as wide as a wider trigger.
export const comboboxPositionerVariants = cva(
  'w-full max-w-md min-w-[var(--anchor-width)] outline-none'
);

export const comboboxPopupVariants = cva([
  'flex max-h-[min(60dvh,var(--available-height))] w-full flex-col overflow-hidden',
  'rounded-window border border-border-structural bg-surface-page shadow-overlay font-sans',
]);

// The fixed panel height keeps the search field still as results shrink. `6.5rem` is the
// sheet's own chrome, and `-m-4` cancels its body padding.
export const comboboxSheetPanelVariants = cva(
  '-m-4 flex h-[calc(85dvh-6.5rem)] flex-col font-sans'
);

// `px-4` lines the field up with the sheet title; the field is `SearchField`'s.
export const comboboxSearchVariants = cva(
  'shrink-0 border-b border-border-structural px-4 py-3 md:px-3 md:py-2'
);

// The `icon` trigger is IconButton's square target, for a value shown beside it.
export const comboboxIconTriggerVariants = cva([
  buttonVariants({ variant: 'ghost', color: 'neutral', size: 'icon' }),
  iconButtonVariants({ size: 'sm' }),
]);

export const comboboxInputVariants = searchFieldInputVariants;

export const comboboxToolbarVariants = cva(
  'flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border-structural px-4 py-2 md:px-3'
);

export const comboboxListVariants = cva('min-h-0 flex-1 overflow-y-auto py-1 empty:py-0');

// Rows size to content, so the 44px touch floor is a `min-height`.
export const comboboxItemVariants = cva([
  'mx-1 grid min-h-11 grid-cols-[1rem_minmax(0,1fr)] items-center gap-2 rounded-control px-2 py-2',
  'md:min-h-[var(--density-row-height)] pointer-coarse:min-h-11',
  'cursor-default select-none text-sm text-neutral-12',
  'data-[highlighted]:bg-surface-control data-[disabled]:text-neutral-11',
]);

export const comboboxEmptyVariants = cva('px-3 py-6 text-center text-sm text-neutral-11 empty:p-0');

export const comboboxFooterVariants = cva([
  'flex min-h-11 shrink-0 items-center gap-2 border-t border-border-structural px-4 py-2',
  'text-sm text-neutral-11 md:min-h-0 md:px-3 pointer-coarse:min-h-11',
]);

export interface ComboboxItemState {
  query: string;
  selected: boolean;
}

export type ComboboxTrigger = 'field' | 'icon' | 'chip';

export interface ComboboxProps<T> {
  items: T[];
  value: T | null;
  onValueChange: (item: T | null) => void;
  /** The text an item is filtered on, and its default row and trigger text. */
  itemToString: (item: T) => string;
  /** A stable unique key. Items are matched to `value` by it, not by reference. */
  itemToKey: (item: T) => string;
  /** Replaces the default substring match; not called for an empty query. */
  filter?: (items: T[], query: string) => T[];
  /** A row that cannot be picked: still listed, announced as disabled, and never chosen. */
  isItemDisabled?: (item: T) => boolean;
  renderItem?: (item: T, state: ComboboxItemState) => ReactNode;
  renderValue?: (item: T | null) => ReactNode;
  label: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: ReactNode;
  /** Controls between search and list, such as filter chips. They narrow `items` themselves. */
  toolbar?: ReactNode;
  /**
   * A row under the list about the selected item. It is never the only route to anything: a tap
   * closes the panel first.
   */
  footer?: ReactNode;
  disabled?: boolean;
  scale?: SelectSize;
  /** Trigger form: `field` (select-styled), `icon` (square, the value beside it) or `chip`. */
  trigger?: ComboboxTrigger;
  align?: 'start' | 'end';
  triggerClassName?: string;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Where focus goes as the panel closes, asked then; `null` or absent sends it to the trigger. */
  finalFocus?: () => HTMLElement | null;
}

/** A finger or a stylus: either raises the on-screen keyboard on a focused field. */
const isTouch = (pointer: string): boolean => pointer === 'touch' || pointer === 'pen';

function triggerVariantsFor(trigger: ComboboxTrigger, scale: SelectSize): string {
  if (trigger === 'icon') return comboboxIconTriggerVariants();
  if (trigger === 'chip') return chipVariants();
  return selectTriggerVariants({ scale });
}

function TriggerContent({ trigger, value }: { trigger: ComboboxTrigger; value: ReactNode }) {
  if (trigger === 'icon') return <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />;
  return (
    <>
      <span className="min-w-0 flex-1 truncate text-start">{value}</span>
      <ChevronDown
        className={
          trigger === 'chip'
            ? 'h-3.5 w-3.5 shrink-0 text-neutral-11 transition-transform group-data-[popup-open]:rotate-180'
            : 'h-4 w-4 shrink-0 text-neutral-11'
        }
        aria-hidden
      />
    </>
  );
}

export function Combobox<T>({
  items,
  value,
  onValueChange,
  itemToString,
  itemToKey,
  filter,
  isItemDisabled,
  renderItem,
  renderValue,
  label,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyMessage = 'No matches',
  toolbar,
  footer,
  disabled,
  scale = 'md',
  trigger = 'field',
  align = 'start',
  triggerClassName,
  open,
  defaultOpen = false,
  onOpenChange,
  finalFocus,
}: ComboboxProps<T>) {
  const isDesktop = useBreakpoint('md');
  const describedBy = useContext(FieldDescriptionContext);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const [query, setQuery] = useState('');
  const isOpen = open ?? uncontrolledOpen;

  const sheetTriggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // A touch open leaves the field unfocused, so the keyboard does not cover the list.
  // How it was opened decides the presentation, not the width.
  const [openedByTouch, setOpenedByTouch] = useState(false);
  const pointerType = useRef('');

  const setOpen = (next: boolean) => {
    if (open === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
    // The sheet has no trigger to return focus to; Base UI returns focus for the popover.
    if (!next && !isDesktop) (finalFocus?.() ?? sheetTriggerRef.current)?.focus();
  };

  const filteredItems = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed === '') return items;
    if (filter) return filter(items, trimmed);
    const needle = trimmed.toLowerCase();
    return items.filter((item) => itemToString(item).toLowerCase().includes(needle));
  }, [items, query, filter, itemToString]);

  const selectedKey = value === null ? null : itemToKey(value);

  const shownValue = renderValue
    ? renderValue(value)
    : value === null
      ? placeholder
      : itemToString(value);
  const triggerClass = cn(triggerVariantsFor(trigger, scale), triggerClassName);
  const triggerContent = <TriggerContent trigger={trigger} value={shownValue} />;

  const panel = (
    <>
      <div className={comboboxSearchVariants()}>
        <div className={searchFieldVariants()}>
          <SearchGlyph />
          <BaseCombobox.Input
            ref={searchRef}
            aria-label={`Search ${label}`}
            placeholder={searchPlaceholder}
            autoComplete="off"
            spellCheck={false}
            className={comboboxInputVariants()}
          />
          {query !== '' && (
            // Not Base UI's `Clear`, which clears the chosen value as well.
            <button
              type="button"
              aria-label="Clear search"
              className={searchFieldClearVariants()}
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
      {toolbar !== undefined && (
        <div data-combobox-toolbar="" className={comboboxToolbarVariants()}>
          {toolbar}
        </div>
      )}
      <BaseCombobox.Empty className={comboboxEmptyVariants()}>{emptyMessage}</BaseCombobox.Empty>
      <BaseCombobox.List aria-label={label} className={comboboxListVariants()}>
        {(item: T) => {
          const selected = itemToKey(item) === selectedKey;
          return (
            <BaseCombobox.Item
              key={itemToKey(item)}
              value={item}
              disabled={isItemDisabled?.(item)}
              className={comboboxItemVariants()}
            >
              <span className="flex h-4 w-4 items-center">
                <BaseCombobox.ItemIndicator className="flex items-center">
                  <Check className="h-4 w-4" aria-hidden />
                </BaseCombobox.ItemIndicator>
              </span>
              <div className="min-w-0">
                {renderItem ? renderItem(item, { query, selected }) : itemToString(item)}
              </div>
            </BaseCombobox.Item>
          );
        }}
      </BaseCombobox.List>
      {footer !== undefined && (
        <div data-combobox-footer="" className={comboboxFooterVariants()}>
          {footer}
        </div>
      )}
    </>
  );

  return (
    <BaseCombobox.Root
      items={items}
      filteredItems={filteredItems}
      value={value}
      onValueChange={(item) => onValueChange(item)}
      inputValue={query}
      onInputValueChange={(next) => setQuery(next)}
      open={isOpen}
      onOpenChange={(next) => setOpen(next)}
      itemToStringLabel={itemToString}
      isItemEqualToValue={(a: T, b: T) => itemToKey(a) === itemToKey(b)}
      disabled={disabled}
      inline={!isDesktop}
      autoHighlight
    >
      {isDesktop ? (
        <BaseCombobox.Trigger aria-label={label} className={triggerClass}>
          {triggerContent}
        </BaseCombobox.Trigger>
      ) : (
        // An inline root stays open, so this button carries the trigger role and aria.
        <button
          ref={sheetTriggerRef}
          type="button"
          role="combobox"
          aria-label={label}
          aria-describedby={describedBy}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          disabled={disabled}
          data-disabled={disabled ? '' : undefined}
          data-popup-open={isOpen ? '' : undefined}
          className={triggerClass}
          onPointerDown={(event) => {
            pointerType.current = event.pointerType;
          }}
          onClick={(event) => {
            // `detail` counts pointer clicks; Enter and Space report 0.
            setOpenedByTouch(event.detail !== 0 && isTouch(pointerType.current));
            setOpen(true);
          }}
        >
          {triggerContent}
        </button>
      )}

      {isDesktop ? (
        <BaseCombobox.Portal container={getPortalContainerRef()}>
          <BaseCombobox.Positioner
            sideOffset={4}
            align={align}
            className={comboboxPositionerVariants()}
            style={{ zIndex: Z_LISTBOX }}
          >
            <BaseCombobox.Popup
              data-combobox-popup=""
              initialFocus={(openType) => (isTouch(openType) ? false : (searchRef.current ?? true))}
              finalFocus={() => finalFocus?.() ?? true}
              className={comboboxPopupVariants()}
            >
              {panel}
            </BaseCombobox.Popup>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      ) : (
        <BottomSheet
          isOpen={isOpen}
          onClose={() => setOpen(false)}
          title={label}
          initialFocus={openedByTouch ? undefined : searchRef}
        >
          <div className={comboboxSheetPanelVariants()}>{panel}</div>
        </BottomSheet>
      )}
    </BaseCombobox.Root>
  );
}
