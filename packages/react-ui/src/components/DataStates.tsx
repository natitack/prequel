/**
 * What a data surface shows while it has no data: `LoadingState`, `EmptyState`, `ErrorState`, and
 * `QueryBody` picks between them. It takes the query structurally, so no data library is imported.
 */

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Alert, type AlertVariant } from './Alert';
import { Button } from './Button';
import { Spinner } from './Spinner';
import { cn } from '../lib/cn';

export const loadingStateVariants = cva(
  'flex items-center justify-center gap-2 py-10 font-sans text-sm text-neutral-11'
);

// `outline` frames a state standing alone on a page; `plain` sits inside a card with an edge.
export const emptyStateVariants = cva(
  'flex flex-col items-center gap-2 px-6 text-center font-sans',
  {
    variants: {
      variant: {
        plain: 'py-8',
        outline: 'rounded-surface border border-dashed border-border-structural py-12',
      },
    },
    defaultVariants: { variant: 'plain' },
  }
);

export const errorStateVariants = cva('flex flex-wrap items-center gap-x-3 gap-y-2');

export const inlineErrorVariants = cva('font-sans text-sm text-destructive-11');

type EmptyStateVariant = NonNullable<VariantProps<typeof emptyStateVariants>['variant']>;

export interface LoadingStateProps {
  label?: string;
  className?: string;
}

export interface EmptyStateProps {
  title: string;
  /** What the user can do about it; omit a sentence that restates the title. */
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  variant?: EmptyStateVariant;
  className?: string;
}

export interface ErrorStateProps {
  title?: string;
  description?: ReactNode;
  status?: number;
  maintenance?: boolean;
  /** Renders a retry button, except for 401 and 403, which a retry cannot fix. */
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export interface InlineErrorProps {
  error: unknown;
  fallback?: string;
  className?: string;
}

export interface QueryLike<T> {
  isPending: boolean;
  isError?: boolean;
  error: unknown;
  data: T | undefined;
  refetch?: () => unknown;
}

export interface QueryBodyProps<T> {
  query: QueryLike<T>;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  loading?: ReactNode;
  renderError?: (error: unknown, retry: (() => void) | undefined) => ReactNode;
  children: (data: T) => ReactNode;
}

interface StatusCopy {
  variant: AlertVariant;
  title: string;
  description?: string;
  retryable: boolean;
}

// 401 and 403 are states of the visitor, not failures: no error paint, and no retry.
const STATUS_COPY: Record<number, StatusCopy> = {
  401: {
    variant: 'warning',
    title: 'Signed out',
    description: 'Reload the page to sign in again.',
    retryable: false,
  },
  403: {
    variant: 'info',
    title: 'Private',
    description: 'Your account is not on the access list.',
    retryable: false,
  },
  503: {
    variant: 'warning',
    title: 'Not available',
    description: 'This deployment is not configured for it.',
    retryable: true,
  },
};

// A maintenance 503 is a deliberate takedown, so it has copy that no status picks.
const MAINTENANCE_COPY: StatusCopy = {
  variant: 'warning',
  title: 'Down for maintenance',
  description: 'Back shortly.',
  retryable: true,
};

const DEFAULT_COPY: StatusCopy = {
  variant: 'error',
  title: 'Something went wrong',
  retryable: true,
};

export function errorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}

function errorMaintenance(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'maintenance' in error
    ? error.maintenance === true
    : false;
}

function errorText(error: unknown): string | undefined {
  return error instanceof Error && error.message !== '' ? error.message : undefined;
}

export function LoadingState({ label = 'Loading…', className }: LoadingStateProps) {
  return (
    <div role="status" data-loading-state="" className={cn(loadingStateVariants(), className)}>
      <Spinner size="md" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon: Icon,
  action,
  variant = 'plain',
  className,
}: EmptyStateProps) {
  return (
    <div className={cn(emptyStateVariants({ variant }), className)}>
      {Icon && <Icon className="h-8 w-8 text-neutral-9" aria-hidden />}
      <p className="text-sm font-medium text-neutral-12">{title}</p>
      {description !== undefined && (
        <p className="max-w-sm text-sm text-neutral-11">{description}</p>
      )}
      {action !== undefined && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  status,
  maintenance = false,
  onRetry,
  retryLabel = 'Try again',
  className,
}: ErrorStateProps) {
  const copy = maintenance
    ? MAINTENANCE_COPY
    : (status !== undefined && STATUS_COPY[status]) || DEFAULT_COPY;
  const detail = description ?? copy.description;

  return (
    <Alert variant={copy.variant}>
      <div className={cn(errorStateVariants(), className)}>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title ?? copy.title}</p>
          {detail !== undefined && <p className="text-sm">{detail}</p>}
        </div>
        {onRetry && copy.retryable && (
          <Button size="sm" variant="outline" color="neutral" onClick={onRetry}>
            {retryLabel}
          </Button>
        )}
      </div>
    </Alert>
  );
}

export function InlineError({
  error,
  fallback = 'That did not work.',
  className,
}: InlineErrorProps) {
  if (error === null || error === undefined) return null;
  const text = typeof error === 'string' && error !== '' ? error : errorText(error);
  return (
    <p role="alert" className={cn(inlineErrorVariants(), className)}>
      {text ?? fallback}
    </p>
  );
}

/** `children` only receives defined data: no screen reads a request still in flight. */
export function QueryBody<T>({
  query,
  isEmpty,
  empty,
  loading,
  renderError,
  children,
}: QueryBodyProps<T>) {
  if (query.isPending) return <>{loading ?? <LoadingState />}</>;

  if (query.isError === true || (query.error !== null && query.error !== undefined)) {
    const { refetch } = query;
    const retry = refetch ? () => void refetch() : undefined;
    const custom = renderError?.(query.error, retry);
    if (custom !== undefined) return <>{custom}</>;
    const status = errorStatus(query.error);
    const maintenance = errorMaintenance(query.error);
    // A status with copy of its own keeps it: a 403's message is the transport's wording.
    const known = maintenance || (status !== undefined && status in STATUS_COPY);
    return (
      <ErrorState
        status={status}
        maintenance={maintenance}
        description={known ? undefined : errorText(query.error)}
        onRetry={retry}
      />
    );
  }

  const { data } = query;
  if (data === undefined) return <>{empty ?? null}</>;
  const nothing = isEmpty ? isEmpty(data) : Array.isArray(data) && data.length === 0;
  if (nothing && empty !== undefined) return <>{empty}</>;
  return <>{children(data)}</>;
}

export type { EmptyStateVariant };
