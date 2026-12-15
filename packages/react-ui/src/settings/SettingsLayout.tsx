// Sub-pages of a settings area, one route each. At `md` and up the index is a side nav.
// Below `md`, given `renderSection`, every section is one page; without it, each is a screen.
// Imports no router: the app supplies `linkComponent`, as it does to `AppShell`.

import { type ComponentType, type ReactNode, useEffect, useId, useRef } from 'react';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { useBreakpoint } from '../hooks/useBreakpoint';
import { cn } from '../lib/cn';

export const settingsLayoutVariants = cva(
  'flex flex-col gap-4 font-sans md:grid md:grid-cols-[14rem_minmax(0,1fr)] md:items-start md:gap-8'
);

// 44px for touch, the density row for a mouse from `md`.
export const settingsNavLinkVariants = cva([
  'flex min-h-11 items-center gap-3 rounded-control px-3 py-1.5 text-sm font-medium md:min-h-[var(--density-row-height)] md:py-0 pointer-coarse:min-h-11',
  'text-neutral-11 transition-colors hover:bg-surface-control hover:text-neutral-12',
  'aria-[current=page]:bg-surface-control aria-[current=page]:text-neutral-12',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
]);

export const settingsBackLinkVariants = cva([
  '-ms-1 inline-flex min-h-11 items-center gap-1 self-start rounded-control text-sm font-medium md:hidden',
  'text-neutral-11 transition-colors hover:text-neutral-12',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

export interface SettingsSection {
  id: string;
  title: string;
  icon?: LucideIcon;
  /** What it holds, under its name in the index below `md`, so a setting is found by its name. */
  description?: string;
  /** The label over a run of sections in the index. */
  group?: string;
}

export interface SettingsLinkProps {
  /** A section id, or `null` for the index. */
  section: string | null;
  className: string;
  'aria-current'?: 'page';
  children: ReactNode;
}

export interface SettingsLayoutProps {
  sections: readonly SettingsSection[];
  /** The section on screen, or `null` on the bare path. */
  current: string | null;
  /** Renders a link to a section; wraps the app's router link. */
  linkComponent: ComponentType<SettingsLinkProps>;
  label?: string;
  /** The link back to the index below `md`; the default names where it goes. */
  backLabel?: string;
  /** Called at `md` and up with `current` null, so the index never sits beside an empty pane. */
  onSelectDefault?: (id: string) => void;
  /** Shown when `current` names no section. Without it, an unknown id shows the index. */
  notFound?: ReactNode;
  // Given, below `md`, each section renders on one page under its heading, not as a list of links.
  // At `md` and up, `children` renders as before.
  renderSection?: (id: string) => ReactNode;
  children: ReactNode;
  className?: string;
}

interface StackedSectionsProps {
  sections: readonly SettingsSection[];
  current: string | null;
  renderSection: (id: string) => ReactNode;
  className?: string;
}

/** Below `md`: every section on one page, the one the address names scrolled to. */
function StackedSections({ sections, current, renderSection, className }: StackedSectionsProps) {
  const headingId = useId();
  const placed = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    if (current === null) return;
    placed.current.get(current)?.scrollIntoView?.({ block: 'start' });
  }, [current]);

  return (
    <div className={cn('flex flex-col gap-10 font-sans', className)}>
      {sections.map(({ id, title }) => (
        <section
          key={id}
          ref={(element) => {
            if (element) placed.current.set(id, element);
            else placed.current.delete(id);
          }}
          aria-labelledby={`${headingId}-${id}`}
          className="flex min-w-0 scroll-mt-4 flex-col gap-4"
        >
          <h2 id={`${headingId}-${id}`} className="text-lg font-semibold text-neutral-12">
            {title}
          </h2>
          {renderSection(id)}
        </section>
      ))}
    </div>
  );
}

/** Sections with one `group` in a row, in the order given. */
function bySection(sections: readonly SettingsSection[]) {
  const runs: { group: string | undefined; sections: SettingsSection[] }[] = [];
  for (const section of sections) {
    const last = runs.at(-1);
    if (last && last.group === section.group) last.sections.push(section);
    else runs.push({ group: section.group, sections: [section] });
  }
  return runs;
}

export function SettingsLayout({
  sections,
  current,
  linkComponent: SectionLink,
  label = 'Settings',
  backLabel = 'All settings',
  onSelectDefault,
  notFound,
  renderSection,
  children,
  className,
}: SettingsLayoutProps) {
  const headingId = useId();
  const isDesktop = useBreakpoint('md');
  const open = sections.find((section) => section.id === current) ?? null;
  const firstId = sections[0]?.id;
  const missing = current !== null && open === null;
  const hasPane = open !== null || (missing && notFound !== undefined);

  useEffect(() => {
    if (isDesktop && current === null && firstId !== undefined) onSelectDefault?.(firstId);
  }, [isDesktop, current, firstId, onSelectDefault]);

  // An address naming no section still says so, under the way back.
  if (!isDesktop && renderSection !== undefined && !missing) {
    return (
      <StackedSections
        sections={sections}
        current={current}
        renderSection={renderSection}
        className={className}
      />
    );
  }

  return (
    <div className={cn(settingsLayoutVariants(), className)}>
      {/* Below `md` the index and a section are two screens, not two columns. */}
      <nav aria-label={label} className={cn(hasPane && 'hidden md:block')}>
        <div className="flex flex-col gap-4">
          {bySection(sections).map((run, index) => (
            <div key={run.sections[0]?.id} className="flex flex-col gap-1">
              {run.group !== undefined && (
                <p
                  id={`${headingId}-group-${index}`}
                  className="px-3 text-xs font-medium text-neutral-11"
                >
                  {run.group}
                </p>
              )}
              <ul
                aria-labelledby={
                  run.group === undefined ? undefined : `${headingId}-group-${index}`
                }
                className="flex flex-col gap-1"
              >
                {run.sections.map(({ id, title, description, icon: Icon }) => (
                  <li key={id}>
                    <SectionLink
                      section={id}
                      className={settingsNavLinkVariants()}
                      aria-current={id === current ? 'page' : undefined}
                    >
                      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate">{title}</span>
                        {!isDesktop && !hasPane && description !== undefined && (
                          <span className="truncate text-xs font-normal text-neutral-11">
                            {description}
                          </span>
                        )}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 md:hidden" aria-hidden />
                    </SectionLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      {open !== null && (
        <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4">
          <SectionLink section={null} className={settingsBackLinkVariants()}>
            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
            {backLabel}
          </SectionLink>
          <h2 id={headingId} className="text-lg font-semibold text-neutral-12">
            {open.title}
          </h2>
          {children}
        </section>
      )}

      {missing && notFound !== undefined && (
        <div className="flex min-w-0 flex-col gap-4">
          <SectionLink section={null} className={settingsBackLinkVariants()}>
            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
            {backLabel}
          </SectionLink>
          {notFound}
        </div>
      )}
    </div>
  );
}
