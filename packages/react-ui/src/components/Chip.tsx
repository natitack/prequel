/**
 * A pill-shaped button for a row of small choices: a toggle (`pressed`), a trigger for a
 * menu or list (`chevron`, which takes a `ref`), or a plain action. Selected is a surface change,
 * and a pressed chip gets a check, so on is not said by shade alone.
 */

import { isValidElement, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

export const chipVariants = cva(
  [
    'group inline-flex min-h-11 min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border font-sans',
    'transition-colors',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
    'disabled:cursor-not-allowed disabled:opacity-50',
  ],
  {
    variants: {
      active: {
        true: 'border-neutral-11 bg-surface-control text-neutral-12',
        false: [
          'border-border-interactive bg-transparent text-neutral-11',
          'hover:bg-surface-control hover:text-neutral-12',
          // An open menu or list keeps its trigger looking held.
          'data-[popup-open]:bg-surface-control data-[popup-open]:text-neutral-12',
        ],
      },
      // 44px for touch: the floor is the finger, so `sm` draws smaller inside it.
      size: {
        sm: 'px-2.5 text-xs md:min-h-7 pointer-coarse:min-h-11',
        md: 'px-3 text-sm md:min-h-8 pointer-coarse:min-h-11',
      },
    },
    defaultVariants: {
      active: false,
      size: 'md',
    },
  }
);

// For touch the `sm` chip is a 44px button with a 32px face drawn inside it, so the row
// stays above the touch floor. The face follows the button through `group-`.
export const chipHitVariants = cva([
  'group inline-flex min-h-11 min-w-11 shrink-0 items-center md:min-h-0 md:min-w-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
  'focus:outline-none disabled:cursor-not-allowed',
]);

export const chipFaceVariants = cva(
  [
    'inline-flex min-h-8 w-full min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border px-2.5 font-sans text-xs md:min-h-7 pointer-coarse:min-h-8',
    'transition-colors',
    'group-focus-visible:ring-2 group-focus-visible:ring-offset-2 group-focus-visible:ring-primary-8',
    'group-disabled:opacity-50',
  ],
  {
    variants: {
      active: {
        true: 'border-neutral-11 bg-surface-control text-neutral-12',
        false: [
          'border-border-interactive bg-transparent text-neutral-11',
          'group-hover:bg-surface-control group-hover:text-neutral-12',
          'group-data-[popup-open]:bg-surface-control group-data-[popup-open]:text-neutral-12',
        ],
      },
    },
    defaultVariants: { active: false },
  }
);

type ChipCvaProps = VariantProps<typeof chipVariants>;

export type ChipSize = NonNullable<ChipCvaProps['size']>;

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children?: ReactNode;
  /** A glyph before the words. A pressed chip without one shows a check; `null` opts out. */
  icon?: LucideIcon | ReactNode;
  pressed?: boolean;
  /** Opens a menu or list: a chevron, turned while open. `'md'` draws it from `md` up only. */
  chevron?: boolean | 'md';
  /** After the words and outside their truncation, so a long label never cuts it: a count. */
  trailing?: ReactNode;
  size?: ChipSize;
  ref?: Ref<HTMLButtonElement>;
}

function renderIcon(icon: ChipProps['icon']): ReactNode {
  if (icon === undefined || icon === null) return null;
  if (isValidElement(icon)) return icon;
  const Icon = icon as LucideIcon;
  return <Icon className="h-4 w-4 shrink-0" aria-hidden />;
}

export function Chip({
  children,
  icon,
  pressed,
  chevron = false,
  trailing,
  size = 'md',
  type = 'button',
  className,
  ref,
  ...props
}: ChipProps) {
  const glyph =
    pressed === true && icon === undefined ? (
      <Check className="-ms-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
    ) : (
      renderIcon(icon)
    );
  const content = (
    <>
      {glyph}
      {children !== undefined && children !== null && (
        <span className="min-w-0 truncate">{children}</span>
      )}
      {trailing !== undefined && trailing !== null && (
        <span className="shrink-0 tabular-nums">{trailing}</span>
      )}
      {chevron !== false && (
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-neutral-11 transition-transform group-data-[popup-open]:rotate-180',
            chevron === 'md' && 'hidden md:block'
          )}
          aria-hidden
        />
      )}
    </>
  );
  if (size === 'sm') {
    return (
      <button
        ref={ref}
        type={type}
        aria-pressed={pressed}
        className={cn(chipHitVariants(), className)}
        {...props}
      >
        <span className={chipFaceVariants({ active: pressed === true })}>{content}</span>
      </button>
    );
  }
  return (
    <button
      ref={ref}
      type={type}
      aria-pressed={pressed}
      className={cn(chipVariants({ active: pressed === true, size }), className)}
      {...props}
    >
      {content}
    </button>
  );
}
