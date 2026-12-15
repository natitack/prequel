import { NavigationMenu } from '@workers/react-ui';

// Links only: a `<nav>` and a list, with no trigger or popup, so SSR and hydration match.

/** The canonical use: a few links, the page being shown marked. */
export function Default() {
  return (
    <NavigationMenu aria-label="Example">
      <NavigationMenu.Link href="#overview" current="page">
        Overview
      </NavigationMenu.Link>
      <NavigationMenu.Link href="#activity">Activity</NavigationMenu.Link>
      <NavigationMenu.Link href="#settings">Settings</NavigationMenu.Link>
    </NavigationMenu>
  );
}

/** The current link changes colour and underline only: both rows are the same width. */
export function CurrentMovesNothing() {
  return (
    <div className="flex flex-col items-start gap-2">
      <NavigationMenu aria-label="Home is current">
        <NavigationMenu.Link href="#home" current="page">
          Home
        </NavigationMenu.Link>
        <NavigationMenu.Link href="#blog">Blog</NavigationMenu.Link>
      </NavigationMenu>
      <NavigationMenu aria-label="Blog is current">
        <NavigationMenu.Link href="#home">Home</NavigationMenu.Link>
        <NavigationMenu.Link href="#blog" current>
          Blog
        </NavigationMenu.Link>
      </NavigationMenu>
    </div>
  );
}

/** As a site header composes it: a wordmark on the left, the nav on the right. */
export function SiteHeader() {
  return (
    <div className="border-b border-border-structural">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-4 px-4">
        <a href="#home" className="shrink-0 text-lg font-semibold text-neutral-12">
          Example
        </a>
        <NavigationMenu aria-label="Site">
          <NavigationMenu.Link href="#home" current="page">
            Home
          </NavigationMenu.Link>
          <NavigationMenu.Link href="#blog">Blog</NavigationMenu.Link>
        </NavigationMenu>
      </div>
    </div>
  );
}
