/**
 * Dropdown menu on Base UI: keyboard navigation, focus management and click-outside dismissal.
 * The portal renders at `Z_LISTBOX`, so a menu opened inside a `Dialog` stacks above it.
 */

import { isValidElement, type ReactNode, type ComponentProps } from 'react';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { Check, ChevronRight } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Z_LISTBOX } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';

export const menuVariants = cva([
  // A menu taller than the room beside its trigger scrolls within it, rather than off the screen.
  'min-w-[140px] max-h-[var(--available-height)] overflow-y-auto overscroll-contain',
  'bg-surface-page border border-border-structural rounded-window shadow-overlay',
  'py-1!',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

export const menuItemVariants = cva(
  [
    // `h-[var(--density-row-height)]` follows the density preference; `min-h-11` is the WCAG
    // 2.5.5 floor for touch, where the compact tier would be 32px. min-height beats height.
    'flex items-center gap-3 px-4! py-2! h-[var(--density-row-height)] min-h-11 md:min-h-0 pointer-coarse:min-h-11 font-sans',
    'text-sm text-neutral-11',
    'cursor-default transition-colors',
    'data-[highlighted]:bg-surface-control data-[highlighted]:text-neutral-12',
    'data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed',
  ],
  {
    variants: {
      tone: {
        default: '',
        danger: 'text-destructive-11 data-[highlighted]:text-destructive-12',
      },
      // `inset` pads items without a leading icon so they align under items that have one.
      inset: {
        true: 'pl-10!',
        false: '',
      },
    },
    defaultVariants: {
      tone: 'default',
      inset: false,
    },
  }
);

export const menuLabelVariants = cva([
  'px-4! py-1.5! font-sans text-xs font-medium text-neutral-10',
]);

export const menuSeparatorVariants = cva(['border-t border-border-structural my-1!']);

// Same padding and touch floor as `menuItemVariants`, so radio rows line up. The checked one is
// the selected surface, in medium weight, its check at the end: its state, not only its role.
export const menuRadioItemVariants = cva([
  'flex items-center justify-between gap-2 px-4! py-2! min-h-11 md:min-h-0 pointer-coarse:min-h-11',
  'text-sm text-left cursor-default transition-colors',
  'data-[highlighted]:bg-surface-chrome',
  'data-[checked]:bg-surface-control data-[checked]:font-medium data-[checked]:text-neutral-12',
  'data-[disabled]:opacity-50',
]);

type MenuItemCvaProps = VariantProps<typeof menuItemVariants>;
type MenuItemTone = NonNullable<MenuItemCvaProps['tone']>;

interface MenuContentProps {
  children: ReactNode;
  className?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
}

interface MenuItemProps {
  children: ReactNode;
  onClick?: () => void;
  closeOnClick?: boolean;
  disabled?: boolean;
  className?: string;
  tone?: MenuItemTone;
  inset?: boolean;
  /** The element to draw it as, such as `<a href download />` for a row that is really a link. */
  render?: ComponentProps<typeof BaseMenu.Item>['render'];
}

interface MenuCheckboxItemProps {
  children: ReactNode;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** Whether to close the menu on toggle (default: keep open) */
  closeOnClick?: boolean;
  disabled?: boolean;
  className?: string;
}

interface MenuGroupProps {
  children: ReactNode;
  className?: string;
}

interface MenuLabelProps {
  children: ReactNode;
  className?: string;
}

interface MenuSubTriggerProps {
  children: ReactNode;
  disabled?: boolean;
  inset?: boolean;
  className?: string;
}

interface MenuShortcutProps {
  children: ReactNode;
  className?: string;
}

interface MenuSeparatorProps {
  className?: string;
}

interface MenuRadioItemProps {
  children: ReactNode;
  value: string;
  closeOnClick?: boolean;
  disabled?: boolean;
  className?: string;
}

function MenuContent({ children, className, side = 'bottom', align = 'end' }: MenuContentProps) {
  return (
    <BaseMenu.Portal container={getPortalContainerRef()}>
      {/* The positioner is the layer that is positioned, so it carries the z-index. */}
      <BaseMenu.Positioner
        side={side}
        align={align}
        sideOffset={4}
        className="outline-none"
        style={{ zIndex: Z_LISTBOX }}
      >
        <BaseMenu.Popup className={cn(menuVariants(), className)}>{children}</BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

function MenuItem({
  children,
  onClick,
  closeOnClick = true,
  disabled = false,
  className,
  tone = 'default',
  inset = false,
  render,
}: MenuItemProps) {
  return (
    <BaseMenu.Item
      render={render}
      onClick={onClick}
      closeOnClick={closeOnClick}
      disabled={disabled}
      className={cn(menuItemVariants({ tone, inset }), className)}
    >
      {children}
    </BaseMenu.Item>
  );
}

function MenuCheckboxItem({
  children,
  checked,
  onCheckedChange,
  closeOnClick = false,
  disabled = false,
  className,
}: MenuCheckboxItemProps) {
  return (
    <BaseMenu.CheckboxItem
      checked={checked}
      onCheckedChange={onCheckedChange}
      closeOnClick={closeOnClick}
      disabled={disabled}
      className={cn(menuItemVariants(), 'relative', className)}
    >
      <BaseMenu.CheckboxItemIndicator className="flex items-center justify-center">
        <Check className="h-4 w-4" />
      </BaseMenu.CheckboxItemIndicator>
      {children}
    </BaseMenu.CheckboxItem>
  );
}

function MenuGroup({ children, className }: MenuGroupProps) {
  return <BaseMenu.Group className={className}>{children}</BaseMenu.Group>;
}

function MenuLabel({ children, className }: MenuLabelProps) {
  return (
    <BaseMenu.GroupLabel className={cn(menuLabelVariants(), className)}>
      {children}
    </BaseMenu.GroupLabel>
  );
}

function MenuSubTrigger({
  children,
  disabled = false,
  inset = false,
  className,
}: MenuSubTriggerProps) {
  return (
    <BaseMenu.SubmenuTrigger
      disabled={disabled}
      className={cn(menuItemVariants({ inset }), className)}
    >
      {children}
      <ChevronRight className="ml-auto h-4 w-4" />
    </BaseMenu.SubmenuTrigger>
  );
}

function MenuShortcut({ children, className }: MenuShortcutProps) {
  return (
    <span className={cn('ml-auto text-xs tracking-widest text-neutral-10', className)}>
      {children}
    </span>
  );
}

function MenuSeparator({ className }: MenuSeparatorProps) {
  return <BaseMenu.Separator className={cn(menuSeparatorVariants(), className)} />;
}

function MenuRadioItem({
  children,
  value,
  closeOnClick = true,
  disabled = false,
  className,
}: MenuRadioItemProps) {
  return (
    <BaseMenu.RadioItem
      value={value}
      closeOnClick={closeOnClick}
      disabled={disabled}
      className={cn(menuRadioItemVariants(), className)}
    >
      {children}
      <BaseMenu.RadioItemIndicator className="flex shrink-0 items-center text-primary-11">
        <Check className="h-4 w-4" aria-hidden />
      </BaseMenu.RadioItemIndicator>
    </BaseMenu.RadioItem>
  );
}

interface MenuComponent {
  (props: ComponentProps<typeof BaseMenu.Root>): React.JSX.Element;
  Trigger: typeof MenuTrigger;
  Content: typeof MenuContent;
  Item: typeof MenuItem;
  CheckboxItem: typeof MenuCheckboxItem;
  Separator: typeof MenuSeparator;
  RadioGroup: typeof BaseMenu.RadioGroup;
  RadioItem: typeof MenuRadioItem;
  RadioItemIndicator: typeof BaseMenu.RadioItemIndicator;
  SubMenu: typeof BaseMenu.SubmenuRoot;
  SubTrigger: typeof MenuSubTrigger;
  Group: typeof MenuGroup;
  Label: typeof MenuLabel;
  Shortcut: typeof MenuShortcut;
  /**
   * A handle that ties many `Menu.Trigger`s, each with its own `payload`, to one `Menu`, whose
   * children are then a function of the payload of the trigger that opened it.
   */
  createHandle: typeof BaseMenu.createHandle;
}

function MenuRoot(props: ComponentProps<typeof BaseMenu.Root>) {
  return <BaseMenu.Root {...props} />;
}

type MenuTriggerProps = ComponentProps<typeof BaseMenu.Trigger>;

/**
 * The trigger owns its element: a single element child is handed to Base UI's `render`, so the
 * trigger becomes that element. Otherwise `<Menu.Trigger><Button /></Menu.Trigger>` nests one
 * in a `<button>`, which is invalid HTML.
 */
function MenuTrigger({ children, render, ...props }: MenuTriggerProps) {
  // Only with no caller `render` and a single element child; text stays on Base UI's own button.
  if (render === undefined && isValidElement(children)) {
    return <BaseMenu.Trigger {...props} render={children} />;
  }
  return (
    <BaseMenu.Trigger {...props} render={render}>
      {children}
    </BaseMenu.Trigger>
  );
}

export const Menu = MenuRoot as unknown as MenuComponent;
Menu.Trigger = MenuTrigger;
Menu.Content = MenuContent;
Menu.Item = MenuItem;
Menu.CheckboxItem = MenuCheckboxItem;
Menu.Separator = MenuSeparator;
Menu.RadioGroup = BaseMenu.RadioGroup;
Menu.RadioItem = MenuRadioItem;
Menu.RadioItemIndicator = BaseMenu.RadioItemIndicator;
Menu.SubMenu = BaseMenu.SubmenuRoot;
Menu.SubTrigger = MenuSubTrigger;
Menu.Group = MenuGroup;
Menu.Label = MenuLabel;
Menu.Shortcut = MenuShortcut;
Menu.createHandle = BaseMenu.createHandle;

export type {
  MenuContentProps,
  MenuItemProps,
  MenuCheckboxItemProps,
  MenuSeparatorProps,
  MenuRadioItemProps,
  MenuGroupProps,
  MenuLabelProps,
  MenuSubTriggerProps,
  MenuShortcutProps,
  MenuItemTone,
};
