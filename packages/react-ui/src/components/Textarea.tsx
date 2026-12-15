/**
 * A styled textarea matching `Input`, rendered through Base UI's `Field.Control`.
 * Inside a `Field`, such as `SettingRow`, the row names and describes it; otherwise it adds an id.
 */

import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type TextareaHTMLAttributes,
  type Ref,
  type RefObject,
} from 'react';
import { Field as BaseField } from '@base-ui/react/field';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';

// Omits the fixed-height `min-h-*` tokens: a textarea grows vertically with `resize-y`.
export const textareaVariants = cva(
  [
    'w-full font-sans',
    'bg-surface-page border border-border-interactive rounded-control',
    'text-neutral-12 placeholder:text-neutral-9',
    'transition-colors',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8 focus-visible:border-primary-8',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-surface-control',
    'resize-y',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-base md:text-sm',
        md: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-base',
        lg: 'px-[var(--density-pad-input-x)] py-[var(--density-pad-input-y)] text-lg',
      },
      // The destructive signal is the border; the focus ring stays `primary-8`.
      invalid: {
        true: 'border-destructive-9 focus-visible:border-destructive-8 data-[invalid]:border-destructive-9 aria-invalid:border-destructive-9',
        false: 'data-[invalid]:border-destructive-9 aria-invalid:border-destructive-9',
      },
      // Chromium 123+ grows the field to fit content; elsewhere `useGrowingRows` sets its rows.
      // `resize-none` overrides `resize-y`, so the default output is unchanged.
      autoResize: {
        true: 'field-sizing-content resize-none',
        false: '',
      },
    },
    defaultVariants: {
      size: 'md',
      invalid: false,
      autoResize: false,
    },
  }
);

type TextareaCvaVariantProps = VariantProps<typeof textareaVariants>;
type FieldControlProps = Omit<ComponentProps<typeof BaseField.Control>, 'ref'>;
type TextareaSize = NonNullable<TextareaCvaVariantProps['size']>;

interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'size'> {
  scale?: TextareaSize;
  autoResize?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

function supportsFieldSizing(): boolean {
  return typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content') === true;
}

/**
 * Where `field-sizing` is missing, gives the field as many rows as its text takes, at least
 * `minRows`. Rows, not a pixel height, so the field still stretches and shrinks in a flex row.
 */
function useGrowingRows(
  enabled: boolean,
  minRows: number,
  value: unknown
): RefObject<HTMLTextAreaElement | null> {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = fieldRef.current;
    if (!element || !enabled || supportsFieldSizing()) return;
    const fit = () => {
      const style = getComputedStyle(element);
      const line = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 16) * 1.5;
      const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const height = element.style.height;
      // At no height the scroll height is the text's own, not the stretched field's.
      element.style.height = '0px';
      const lines = Math.round((element.scrollHeight - padding) / line);
      element.style.height = height;
      element.rows = Math.max(minRows, lines);
    };
    fit();
    element.addEventListener('input', fit);
    // A new width rewraps the text; a new height is the field's own rows arriving.
    let width = element.clientWidth;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (element.clientWidth === width) return;
            width = element.clientWidth;
            fit();
          });
    observer?.observe(element);
    return () => {
      element.removeEventListener('input', fit);
      observer?.disconnect();
      element.rows = minRows;
    };
  }, [enabled, minRows, value]);
  return fieldRef;
}

export function Textarea({
  scale = 'md',
  autoResize = false,
  className = '',
  ref,
  ...props
}: TextareaProps) {
  const field = useGrowingRows(autoResize, props.rows ?? 2, props.value);
  useImperativeHandle(ref, () => field.current as HTMLTextAreaElement, [field]);
  const invalid =
    props['aria-invalid'] === true ||
    props['aria-invalid'] === 'true' ||
    (typeof props['aria-invalid'] === 'string' && props['aria-invalid'] !== 'false');

  // `render` makes `Field.Control` a `<textarea>`; the attributes pass through to it.
  return (
    <BaseField.Control
      {...(props as FieldControlProps)}
      ref={field as Ref<HTMLElement>}
      render={<textarea />}
      className={cn(textareaVariants({ size: scale, invalid, autoResize }), className)}
    />
  );
}

export type { TextareaProps, TextareaSize };
