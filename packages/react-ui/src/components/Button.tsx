import { Button as BaseButton } from '@base-ui/react/button';
import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import {
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  isValidElement,
} from 'react';
import { type LucideIcon, Loader2 } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// CVA composes `variant` and `color` as one compound row per pair. The shadcn names are not
// exposed: `solid` + `accent` is the shadcn `default`. `buttonVariants` stays exported for what
// `render` cannot reach. Design rules: packages/react-ui/docs/DESIGN-LANGUAGE.md.
export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center',
    'font-sans font-medium rounded-control',
    // Motion tokens set the duration and easing, so no `duration-*` class is used.
    'transition-[color,background-color,border-color,box-shadow]',
    // Scalar `ring-2`, not `ring-[var(--ring-width)]`: tailwind-merge reads that as a colour.
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
    'select-none',
  ].join(' '),
  {
    variants: {
      variant: {
        solid: '',
        outline: 'border bg-transparent',
        ghost: 'bg-transparent',
        // `link` keeps the 44px touch floor, so it is a target. Inside a run of text, a caller
        // passes `className="min-h-0 pointer-coarse:min-h-0"`, which `cn()` lets win.
        link: 'bg-transparent hover:underline p-0 min-h-11 md:min-h-0 pointer-coarse:min-h-11',
      },
      // Padding comes from the density tokens. `min-h-11` is the 44px touch floor (WCAG 2.5.5);
      // `md:min-h-*` lets a mouse go below it, and `pointer-coarse:` restores it for touch.
      size: {
        sm: 'px-[var(--density-pad-button-x)] py-[var(--density-pad-button-y)] text-sm min-h-11 md:min-h-8 pointer-coarse:min-h-11 gap-1.5',
        md: 'px-[var(--density-pad-button-x)] py-[var(--density-pad-button-y)] text-base min-h-11 md:min-h-10 pointer-coarse:min-h-11 gap-2',
        lg: 'px-[var(--density-pad-button-x)] py-[var(--density-pad-button-y)] text-lg min-h-12 gap-2.5',
        icon: 'p-0 text-base min-h-11 min-w-11 md:min-h-10 md:min-w-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
      },
      // No `success` colour: its rows matched `accent`, so it would say nothing.
      color: {
        accent: '',
        danger: '',
        warning: '',
        info: '',
        neutral: '',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
      },
      loading: {
        true: 'cursor-wait',
        false: '',
      },
    },
    compoundVariants: [
      // Hover steps the background one shade; press steps two and adds an inset. Size stays.
      {
        variant: 'solid',
        color: 'accent',
        class:
          'bg-primary-9 text-primary-foreground hover:bg-primary-10 active:bg-primary-11 active:shadow-[inset_0_1px_2px_oklch(0%_0_0_/_0.18)]',
      },
      {
        variant: 'solid',
        color: 'danger',
        class:
          'bg-destructive-9 text-destructive-foreground hover:bg-destructive-10 active:bg-destructive-11 active:shadow-[inset_0_1px_2px_oklch(0%_0_0_/_0.18)]',
      },
      {
        variant: 'solid',
        color: 'warning',
        class:
          'bg-warning-9 text-warning-contrast hover:bg-warning-10 active:bg-warning-11 active:shadow-[inset_0_1px_2px_oklch(0%_0_0_/_0.18)]',
      },
      {
        variant: 'solid',
        color: 'info',
        class:
          'bg-info-9 text-info-contrast hover:bg-info-10 active:bg-info-11 active:shadow-[inset_0_1px_2px_oklch(0%_0_0_/_0.18)]',
      },
      {
        variant: 'solid',
        color: 'neutral',
        class:
          'bg-neutral-9 text-neutral-foreground hover:bg-neutral-10 active:bg-neutral-11 active:shadow-[inset_0_1px_2px_oklch(0%_0_0_/_0.18)]',
      },
      // `neutral` names the border role token directly; chromatic colours use step 7.
      {
        variant: 'outline',
        color: 'accent',
        class: 'border-primary-7 text-primary-11 hover:bg-primary-3 active:bg-primary-4',
      },
      {
        variant: 'outline',
        color: 'danger',
        class:
          'border-destructive-7 text-destructive-11 hover:bg-destructive-3 active:bg-destructive-4',
      },
      {
        variant: 'outline',
        color: 'warning',
        class: 'border-warning-7 text-warning-11 hover:bg-warning-3 active:bg-warning-4',
      },
      {
        variant: 'outline',
        color: 'info',
        class: 'border-info-7 text-info-11 hover:bg-info-3 active:bg-info-4',
      },
      {
        variant: 'outline',
        color: 'neutral',
        class:
          'border-border-interactive text-neutral-12 hover:bg-surface-control active:bg-neutral-4',
      },
      // A link to the current page keeps its hover fill, as `aria-current="page"` links do.
      {
        variant: 'ghost',
        color: 'accent',
        class:
          'text-primary-11 hover:bg-primary-3 active:bg-primary-4 aria-[current=page]:bg-primary-3',
      },
      {
        variant: 'ghost',
        color: 'danger',
        class:
          'text-destructive-11 hover:bg-destructive-3 active:bg-destructive-4 aria-[current=page]:bg-destructive-3',
      },
      {
        variant: 'ghost',
        color: 'warning',
        class:
          'text-warning-11 hover:bg-warning-3 active:bg-warning-4 aria-[current=page]:bg-warning-3',
      },
      {
        variant: 'ghost',
        color: 'info',
        class: 'text-info-11 hover:bg-info-3 active:bg-info-4 aria-[current=page]:bg-info-3',
      },
      {
        variant: 'ghost',
        color: 'neutral',
        class:
          'text-neutral-12 hover:bg-surface-control active:bg-neutral-4 aria-[current=page]:bg-surface-control',
      },
      {
        variant: 'link',
        color: 'accent',
        class: 'text-primary-11 hover:text-primary-12 active:text-primary-12',
      },
      {
        variant: 'link',
        color: 'danger',
        class: 'text-destructive-11 hover:text-destructive-12 active:text-destructive-12',
      },
      {
        variant: 'link',
        color: 'warning',
        class: 'text-warning-11 hover:text-warning-12 active:text-warning-12',
      },
      {
        variant: 'link',
        color: 'info',
        class: 'text-info-11 hover:text-info-12 active:text-info-12',
      },
      {
        variant: 'link',
        color: 'neutral',
        class: 'text-neutral-11 hover:text-neutral-12 active:text-neutral-12',
      },
    ],
    defaultVariants: {
      variant: 'solid',
      size: 'md',
      color: 'accent',
      fullWidth: false,
      loading: false,
    },
  }
);

type ButtonCvaVariantProps = VariantProps<typeof buttonVariants>;
type ButtonVariant = NonNullable<ButtonCvaVariantProps['variant']>;
type ButtonColor = NonNullable<ButtonCvaVariantProps['color']>;
type ButtonSize = NonNullable<ButtonCvaVariantProps['size']>;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  color?: ButtonColor;
  size?: ButtonSize;
  /** Loading state - shows spinner and disables interaction */
  loading?: boolean;
  /** Text shown during loading (defaults to children) */
  loadingText?: string;
  leftIcon?: LucideIcon | ReactNode;
  rightIcon?: LucideIcon | ReactNode;
  fullWidth?: boolean;
  children?: ReactNode;
  /**
   * Element drawn in place of the `<button>`, such as a router `Link`. Disabled or loading, it
   * leaves the tab order and swallows its click.
   */
  render?: ReactElement;
  /** The `<button>` element; a Base UI `render` slot needs its ref to focus. */
  ref?: Ref<HTMLButtonElement>;
}

const iconSizes: Record<ButtonSize, string> = {
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  // `icon` size renders a single glyph; use the `md` icon metric.
  icon: 'w-5 h-5',
};

const spinnerSizes: Record<ButtonSize, string> = {
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
  icon: 'w-4 h-4',
};

function renderIcon(icon: LucideIcon | ReactNode, sizeClass: string): ReactNode {
  if (!icon) {
    return null;
  }
  if (isValidElement(icon)) {
    return icon;
  }
  // forwardRef components are objects, not functions: they carry a `$$typeof` tag.
  if (typeof icon === 'function' || (typeof icon === 'object' && '$$typeof' in icon)) {
    const IconComponent = icon as LucideIcon;
    return <IconComponent className={sizeClass} aria-hidden="true" />;
  }
  return icon;
}

// Capture phase, so the click stops before a router `Link` navigates from `onClick`.
function swallowClick(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
}

const disabledLinkProps = { 'aria-disabled': true, tabIndex: -1, onClickCapture: swallowClick };

/** `Button` drawn on the element `render` gives, without button semantics. */
function RenderedButton({
  render,
  disabled,
  props,
  ref,
}: {
  render: ReactElement;
  disabled: boolean;
  props: Record<string, unknown>;
  ref?: Ref<HTMLButtonElement>;
}) {
  return useRender({
    render,
    ref,
    props: disabled ? mergeProps<'a'>(props, disabledLinkProps) : props,
  });
}

export function Button({
  variant = 'solid',
  color = 'accent',
  size = 'md',
  loading = false,
  loadingText,
  leftIcon,
  rightIcon,
  fullWidth = false,
  className,
  disabled,
  children,
  render,
  ref,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const isLink = variant === 'link';

  const combinedClassName = cn(
    buttonVariants({
      variant,
      // `link` brings its own sizing, so its size key is passed as `null`, which CVA disables.
      size: isLink ? null : size,
      color,
      fullWidth,
      loading,
    }),
    className
  );

  // React 19 types `formAction` as possibly a function; Base UI accepts only strings.
  const { formAction, ...restProps } = props;

  const content = loading ? (
    <>
      <Loader2 className={`animate-spin ${spinnerSizes[size]}`} aria-hidden="true" />
      {loadingText ?? children}
      <span className="sr-only">Loading</span>
    </>
  ) : (
    <>
      {leftIcon && renderIcon(leftIcon, iconSizes[size])}
      {children}
      {rightIcon && renderIcon(rightIcon, iconSizes[size])}
    </>
  );

  if (render !== undefined) {
    // `disabled:` matches only a form control, so a link carries the look itself.
    return (
      <RenderedButton
        render={render}
        ref={ref}
        disabled={isDisabled}
        props={{
          ...restProps,
          className: cn(combinedClassName, isDisabled && 'pointer-events-none opacity-50'),
          'aria-busy': loading || undefined,
          children: content,
        }}
      />
    );
  }

  return (
    <BaseButton
      ref={ref}
      className={combinedClassName}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-disabled={isDisabled || undefined}
      // Base UI does not support function `formAction`s yet, so only a string is passed.
      formAction={typeof formAction === 'string' ? formAction : undefined}
      {...restProps}
    >
      {content}
    </BaseButton>
  );
}

export type { ButtonProps, ButtonVariant, ButtonColor, ButtonSize };
