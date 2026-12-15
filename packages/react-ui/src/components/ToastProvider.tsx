/**
 * Transient confirmations, announced without taking focus. A wrapper over Base UI's `Toast`.
 * A live region created with its message is not reliably announced; mount one at the root.
 * `F6` moves focus into the viewport and pauses timers; `Escape` closes a focused toast.
 */

import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { Toast as BaseToast } from '@base-ui/react/toast';
import { AlertCircle, AlertTriangle, Check, X } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { Z_TOAST } from '../lib/z-index';
import { getPortalContainerRef } from '../lib/portal';

export const toastViewportVariants = cva([
  'fixed inset-x-0 bottom-0 flex flex-col-reverse items-center gap-2 font-sans',
  'p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]',
  // Clicks pass through to the page; each toast opts back in. Base UI keeps it mounted when empty.
  'pointer-events-none outline-none',
]);

export const toastVariants = cva(
  [
    'pointer-events-auto w-full max-w-sm',
    'flex items-start gap-3 p-3 sm:p-4',
    'rounded-surface border shadow-overlay',
    'transition-[opacity,transform]',
    'data-[starting-style]:opacity-0 data-[starting-style]:translate-y-2',
    'data-[ending-style]:opacity-0 data-[ending-style]:translate-y-2',
    // Over the limit a toast is `limited`, not removed, so its text stays in the live region.
    'data-[limited]:opacity-0',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
  ],
  {
    variants: {
      variant: {
        accent: 'bg-primary-3 text-primary-11 border-primary-6',
        warning: 'bg-warning-3 text-warning-11 border-warning-6',
        error: 'bg-destructive-3 text-destructive-11 border-destructive-6',
      },
    },
    defaultVariants: {
      variant: 'accent',
    },
  }
);

export const toastTitleVariants = cva(['text-sm font-medium']);

export const toastDescriptionVariants = cva(['mt-0.5 text-sm opacity-90']);

// A text button in the toast's own tone, with the 44px touch floor.
export const toastActionVariants = cva([
  'mt-2 inline-flex min-h-11 items-center rounded-control px-2 -mx-2 md:min-h-8 pointer-coarse:min-h-11',
  'text-sm font-medium underline underline-offset-4',
  'hover:bg-surface-control transition-colors',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

export const toastCloseVariants = cva([
  '-my-1 -mr-1 ml-auto flex shrink-0 items-center justify-center',
  'h-11 w-11 md:h-8 md:w-8 pointer-coarse:h-11 pointer-coarse:w-11 rounded-control',
  'hover:bg-surface-control transition-colors',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

type ToastCvaProps = VariantProps<typeof toastVariants>;
type ToastVariant = NonNullable<ToastCvaProps['variant']>;

interface ToastOptions {
  /**
   * The message. Required: status is never colour alone, so every toast says what happened.
   */
  title: string;
  description?: string;
  variant?: ToastVariant;
  timeout?: number;
  id?: string;
  action?: ToastAction;
}

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastApi {
  toast: (options: ToastOptions) => string;
  dismiss: (id?: string) => void;
}

interface ToastProviderProps {
  children: ReactNode;
  timeout?: number;
  limit?: number;
  className?: string;
}

const variantIcons: Record<ToastVariant, typeof Check> = {
  accent: Check,
  warning: AlertTriangle,
  error: AlertCircle,
};

function isToastVariant(value: string | undefined): value is ToastVariant {
  return value === 'accent' || value === 'warning' || value === 'error';
}

const ToastMountedContext = createContext(false);

export function ToastProvider({ children, timeout, limit, className }: ToastProviderProps) {
  return (
    <BaseToast.Provider timeout={timeout} limit={limit}>
      <ToastMountedContext.Provider value>{children}</ToastMountedContext.Provider>
      <BaseToast.Portal container={getPortalContainerRef()}>
        <BaseToast.Viewport
          data-toast-viewport=""
          className={cn(toastViewportVariants(), className)}
          style={{ zIndex: Z_TOAST }}
        >
          <ToastList />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  );
}

function ToastList() {
  const { toasts } = BaseToast.useToastManager();

  return (
    <>
      {toasts.map((item) => {
        const variant = isToastVariant(item.type) ? item.type : 'accent';
        const Icon = variantIcons[variant];

        return (
          <BaseToast.Root key={item.id} toast={item} className={cn(toastVariants({ variant }))}>
            <Icon className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1 break-words">
              {/* Base UI's Title is an `<h2>`; `render` keeps the message out of the heading outline.
                  Both parts default to the toast's own text and render nothing when absent. */}
              <BaseToast.Title render={<span className="block" />} />
              <BaseToast.Description className={cn(toastDescriptionVariants())} />
              {/* Renders nothing for a toast fired without an `action`. */}
              <BaseToast.Action className={cn(toastActionVariants())} />
            </div>
            <BaseToast.Close className={cn(toastCloseVariants())} aria-label="Dismiss">
              <X className="h-4 w-4" />
            </BaseToast.Close>
          </BaseToast.Root>
        );
      })}
    </>
  );
}

export function useToast(): ToastApi {
  const mounted = useContext(ToastMountedContext);
  if (!mounted) {
    throw new Error('useToast must be used within a ToastProvider');
  }

  const manager = BaseToast.useToastManager();

  // `manager` re-memoizes on every toast change, so depend on its store-bound methods instead.
  const toast = useCallback(
    ({ title, description, variant = 'accent', timeout, id, action }: ToastOptions) => {
      const toastId: string = manager.add({
        id,
        title,
        description,
        type: variant,
        timeout,
        actionProps: action && {
          children: action.label,
          onClick: () => {
            action.onClick();
            manager.close(toastId);
          },
        },
        // A failure also takes the assertive channel; Base UI announces it once, not twice.
        priority: variant === 'error' ? 'high' : 'low',
      });
      return toastId;
    },
    [manager.add, manager.close]
  );

  const dismiss = useCallback((id?: string) => manager.close(id), [manager.close]);

  return useMemo(() => ({ toast, dismiss }), [toast, dismiss]);
}

export type { ToastProviderProps, ToastOptions, ToastApi, ToastVariant };
