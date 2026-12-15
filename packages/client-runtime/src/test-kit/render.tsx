import type { ComponentType, ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider, type DefaultOptions } from '@tanstack/react-query';
import {
  render,
  renderHook,
  type RenderHookOptions,
  type RenderOptions,
} from '@testing-library/react';
import { ThemeProvider, type ThemeProviderProps } from '@workers/react-ui/theme';

/**
 * A `QueryClient` for one test: no retries and no cache, so a failing fetch fails at once.
 * `options` replaces those defaults, as a test of a production policy such as `queryRetry()` needs.
 */
export function createTestQueryClient(options: DefaultOptions = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0, ...options.queries },
      mutations: { retry: false, ...options.mutations },
    },
  });
}

interface ProviderOptions {
  /** The app's `ThemeProvider` props; `useTheme` throws without one. */
  theme?: Omit<ThemeProviderProps, 'children'>;
  queryClient?: QueryClient;
  /** Further providers, mounted inside the theme and query providers. */
  wrapper?: ComponentType<{ children: ReactNode }>;
}

function providers({
  theme,
  queryClient,
  wrapper: Inner,
}: ProviderOptions & { queryClient: QueryClient }) {
  return function Providers({ children }: { children: ReactNode }) {
    const inner = Inner ? <Inner>{children}</Inner> : children;
    return (
      <QueryClientProvider client={queryClient}>
        {theme ? <ThemeProvider {...theme}>{inner}</ThemeProvider> : inner}
      </QueryClientProvider>
    );
  };
}

export interface RenderWithProvidersOptions
  extends Omit<RenderOptions, 'wrapper'>, ProviderOptions {}

/** Renders `ui` under the providers an SPA's `main.tsx` mounts. */
export function renderWithProviders(
  ui: ReactElement,
  {
    theme,
    queryClient = createTestQueryClient(),
    wrapper,
    ...options
  }: RenderWithProvidersOptions = {}
) {
  const wrapperWithProviders = providers({ theme, queryClient, wrapper });
  return { ...render(ui, { ...options, wrapper: wrapperWithProviders }), queryClient };
}

export interface RenderHookWithProvidersOptions<Props>
  extends Omit<RenderHookOptions<Props>, 'wrapper'>, ProviderOptions {}

/** `renderHook` under the same providers as `renderWithProviders`. */
export function renderHookWithProviders<Result, Props>(
  hook: (props: Props) => Result,
  {
    theme,
    queryClient = createTestQueryClient(),
    wrapper,
    ...options
  }: RenderHookWithProvidersOptions<Props> = {}
) {
  const wrapperWithProviders = providers({ theme, queryClient, wrapper });
  return { ...renderHook(hook, { ...options, wrapper: wrapperWithProviders }), queryClient };
}
