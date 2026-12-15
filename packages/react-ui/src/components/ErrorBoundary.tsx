/**
 * Catches render errors below it. Without a root boundary a throw leaves a blank page, since
 * TanStack Router installs no catch boundary unless a route sets `errorComponent`.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '../lib/cn';

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: (error: Error, reset: () => void) => ReactNode;
  /** Called once per caught error before the fallback renders. It must never throw. */
  onError?: (error: Error, info: ErrorInfo) => void;
  label?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      this.props.onError?.(error, info);
    } catch {
      // A throw here would escape this boundary and recreate the blank page it prevents.
    }
  }

  private readonly reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;

    if (this.props.fallback !== undefined) return this.props.fallback(error, this.reset);

    return (
      <div
        role="alert"
        className={cn(
          'flex items-start gap-3 font-sans',
          'p-3 sm:p-4 rounded-surface border',
          'bg-destructive-3 text-destructive-11 border-destructive-6'
        )}
      >
        <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-2">
          <p className="font-medium">
            {this.props.label === undefined
              ? 'Something went wrong.'
              : `${this.props.label} could not be displayed.`}
          </p>
          {/* The message, never the stack: a stack can carry a file path or a query string. */}
          <p className="text-sm opacity-90 break-words">{error.message}</p>
          <button
            type="button"
            onClick={this.reset}
            className="inline-flex items-center self-start min-h-11 md:min-h-0 pointer-coarse:min-h-11 text-sm font-medium underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
}
