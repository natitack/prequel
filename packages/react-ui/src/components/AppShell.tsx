import type { ComponentType, ReactNode } from 'react';

/**
 * The shared responsive app shell for the SPA products. It owns the `app-shell` test hooks;
 * each product's `linkComponent` keeps its own class strings.
 */

export interface AppShellDestination {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  exact?: boolean;
}

export type AppShellLinkComponent = ComponentType<AppShellDestination>;

export type AppShellAppBarBrand = ReactNode | ((props: { className?: string }) => ReactNode);

export type AppShellAppBarPlacement = 'top' | 'column';

export type AppShellAppBarVisibility = 'always' | 'mobile-only';

export interface AppShellProps {
  /** `'top'`: the app bar spans the page above nav and content; `'column'`: it sits beside it. */
  appBarPlacement?: AppShellAppBarPlacement;
  destinations: AppShellDestination[];
  railBrand: ReactNode;
  appBarBrand: AppShellAppBarBrand;
  /** The nav's mobile bar z-index; `'z-40'` unless an app's own layers need it lower. */
  mobileNavZIndex?: string;
  linkComponent: AppShellLinkComponent;
  appBarControls?: ReactNode;
  bannerSlot?: ReactNode;
  appBarVisibility?: AppShellAppBarVisibility;
  children: ReactNode;
}

const BAR_INTERIOR_CLASS = 'flex h-14 items-center gap-3 px-4';

function BarInterior({
  appBarBrand,
  appBarControls,
}: {
  appBarBrand: AppShellAppBarBrand;
  appBarControls?: ReactNode;
}) {
  return (
    <div className={BAR_INTERIOR_CLASS}>
      {typeof appBarBrand === 'function' ? appBarBrand({ className: 'h-14' }) : appBarBrand}
      <div className="flex-1" />
      {appBarControls}
    </div>
  );
}

const TOP_NAV_CLASS = `fixed inset-x-0 bottom-0 flex items-stretch gap-1 border-t border-border-structural bg-surface-chrome px-2 py-1 pb-[env(safe-area-inset-bottom)] lg:static lg:w-56 lg:flex-col lg:items-start lg:gap-1 lg:border-r lg:border-t-0 lg:px-3 lg:py-6 lg:z-auto lg:min-h-screen`;

const COLUMN_NAV_CLASS = `fixed inset-x-0 bottom-0 flex items-stretch justify-around border-t border-border-structural bg-surface-page pb-[env(safe-area-inset-bottom)] lg:static lg:z-auto lg:min-h-screen lg:w-56 lg:flex-col lg:items-stretch lg:justify-start lg:gap-1 lg:border-r lg:border-t-0 lg:bg-transparent lg:p-3`;

/**
 * `'top'` puts the AppBar above a row of nav and content; `'column'` puts the nav before the bar.
 * `lg:z-auto` is unconditional in both nav strings.
 */
export function AppShell({
  appBarPlacement = 'top',
  destinations,
  railBrand,
  appBarBrand,
  mobileNavZIndex = 'z-40',
  linkComponent: LinkComponent,
  appBarControls,
  bannerSlot,
  appBarVisibility = 'mobile-only',
  children,
}: AppShellProps): React.JSX.Element {
  if (appBarPlacement === 'column') {
    return (
      <div data-testid="app-shell" className="flex min-h-screen flex-col lg:flex-row">
        <nav
          data-testid="app-shell-nav"
          aria-label="Primary"
          className={`${COLUMN_NAV_CLASS} ${mobileNavZIndex}`}
        >
          <div className="hidden items-center gap-2 px-3 py-3 lg:flex">{railBrand}</div>
          <div className="flex flex-1 flex-row justify-around lg:flex-col lg:justify-start lg:gap-0">
            {destinations.map((d) => (
              <LinkComponent key={d.to} {...d} />
            ))}
          </div>
        </nav>
        <div className="flex min-h-screen flex-1 flex-col">
          <header
            data-testid="app-shell-bar"
            className={`sticky top-0 z-30 border-b border-border-structural bg-surface-page/90 backdrop-blur ${
              appBarVisibility === 'mobile-only' ? 'lg:hidden' : ''
            }`}
          >
            <BarInterior appBarBrand={appBarBrand} appBarControls={appBarControls} />
          </header>
          {bannerSlot}
          <div data-testid="app-shell-content" className="flex-1">
            {children}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="app-shell" className="flex min-h-screen flex-col">
      <header
        data-testid="app-shell-bar"
        className="sticky top-0 z-30 border-b border-border-structural bg-surface-chrome/95 backdrop-blur"
      >
        <BarInterior appBarBrand={appBarBrand} appBarControls={appBarControls} />
      </header>
      <div className="flex flex-1 lg:gap-0">
        <nav
          data-testid="app-shell-nav"
          aria-label="Primary"
          className={`${TOP_NAV_CLASS} ${mobileNavZIndex}`}
        >
          <div className="hidden lg:flex lg:h-14 lg:items-center lg:px-4">{railBrand}</div>
          <div className="flex flex-1 flex-row justify-around lg:flex-col lg:justify-start lg:gap-0">
            {destinations.map((d) => (
              <LinkComponent key={d.to} {...d} />
            ))}
          </div>
        </nav>
        <div data-testid="app-shell-content" className="flex min-w-0 flex-1 flex-col">
          {children}
        </div>
      </div>
    </div>
  );
}
