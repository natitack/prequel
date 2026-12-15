import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, cn, IconButton, Input, SegmentedControl } from '@workers/react-ui';
import { useTheme } from '@workers/react-ui/theme';
import PanelRight from 'lucide-react/dist/esm/icons/panel-right.mjs';
import { FORCEABLE_STATES } from './force-state';
import { COMPONENT_NAMES, SCREEN_NAMES, loadPreview, type LoadedPreview } from './registry';
import { ThemeDrawer } from './ThemeDrawer';
import { readView, writeView } from './lab-url';

/**
 * Device frame widths. `px` is the real viewport width the iframe lays out at, so media queries
 * resolve against it; `h` is the height. Desktop fills the rail.
 */
const WIDTHS = [
  { value: 'mobile', label: 'Mobile', px: 375, h: 812 },
  { value: 'tablet', label: 'Tablet', px: 768, h: 1024 },
  { value: 'desktop', label: 'Desktop', px: 0, h: 0 },
] as const;

type WidthId = (typeof WIDTHS)[number]['value'];

/** Height of the sticky header, so the two rails can subtract it. */
const HEADER_H = '57px';

/** One framed viewport onto `preview.html`, so a compare pane frames like the primary one. */
function StagePane({
  label,
  showLabel,
  src,
  frame,
  paneKey,
}: {
  label: string;
  showLabel: boolean;
  src: string;
  frame: { px: number; h: number } | undefined;
  paneKey: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', frame?.px ? 'shrink-0' : 'min-w-0 flex-1')}>
      {showLabel ? <span className="text-sm font-medium text-neutral-11">{label}</span> : null}
      <iframe
        key={paneKey}
        title={`${label} stage`}
        src={src}
        className="block shrink-0 rounded-surface border border-border-structural bg-surface-page"
        style={
          frame?.px
            ? // content-box: border-box would move the 1px border inside the frame, so `md:` would
              // read false at the 768 setting.
              { boxSizing: 'content-box', width: frame.px, height: frame.h }
            : { width: '100%', height: `calc(100vh - ${HEADER_H} - 8rem)` }
        }
      />
    </div>
  );
}

/** Story selector and the compare picker beside it; compare excludes the story on show. */
function StoryBar({
  stories,
  story,
  compare,
  states,
  onPickStory,
  onPickCompare,
  onToggleStates,
}: {
  stories: string[];
  story: string | null;
  compare: string | null;
  states: boolean;
  onPickStory: (name: string | null) => void;
  onPickCompare: (name: string | null) => void;
  onToggleStates: (on: boolean) => void;
}) {
  return (
    <div className="ml-auto flex flex-wrap items-center gap-1.5">
      <Button
        variant={story === null ? 'solid' : 'outline'}
        color="neutral"
        size="sm"
        onClick={() => onPickStory(null)}
      >
        All
      </Button>
      {stories.map((name) => (
        <Button
          key={name}
          variant={story === name ? 'solid' : 'outline'}
          color="neutral"
          size="sm"
          onClick={() => onPickStory(name)}
        >
          {name}
        </Button>
      ))}
      {/* Forced states and compare share the rail, so they are mutually exclusive. */}
      <Button
        variant={states ? 'solid' : 'outline'}
        color="neutral"
        size="sm"
        aria-pressed={states}
        onClick={() => onToggleStates(!states)}
      >
        States
      </Button>
      {/* Offered only beside a left pane; "All" clears the pair, see `writeView`. */}
      {story && !states ? (
        <>
          <span className="px-1 text-sm text-neutral-11">vs</span>
          {stories
            .filter((name) => name !== story)
            .map((name) => (
              <Button
                key={`cmp-${name}`}
                variant={compare === name ? 'solid' : 'outline'}
                color="neutral"
                size="sm"
                aria-pressed={compare === name}
                onClick={() => onPickCompare(compare === name ? null : name)}
              >
                {name}
              </Button>
            ))}
        </>
      ) : null}
    </div>
  );
}

/**
 * The stage: one framed viewport per pane, sized to a real viewport so media queries apply.
 * `bare=0` keeps the story cards; `shots.mjs` captures the same entry with the flag absent.
 */
function StageArea({
  frame,
  stageSrc,
  compareSrc,
  statePanes,
  story,
  compare,
  selected,
}: {
  frame: { px: number; h: number } | undefined;
  stageSrc: string;
  compareSrc: string | null;
  statePanes: { state: string; src: string }[] | null;
  story: string | null;
  compare: string | null;
  selected: string;
}) {
  if (!selected) return null;

  // Each pane is its own document, so a forced `:hover` cannot bleed into its neighbour.
  if (statePanes) {
    return (
      <div className={frame?.px ? 'w-full overflow-x-auto' : 'w-full'}>
        <div className={cn('flex items-start gap-4', frame?.px ? 'w-max' : 'w-full')}>
          {statePanes.map((pane) => (
            <StagePane
              key={pane.state}
              label={`:${pane.state}`}
              showLabel
              src={pane.src}
              frame={frame}
              paneKey={`${selected}:${story ?? ''}:${pane.state}`}
            />
          ))}
        </div>
      </div>
    );
  }
  return (
    // The rail scrolls rather than squeezing the frame, which would hide a phone's layout breaks.
    <div className={frame?.px ? 'w-full overflow-x-auto' : 'w-full'}>
      <div
        className={cn(
          'flex items-start gap-4',
          // A fixed frame keeps its width and the rail scrolls (`w-max`). Desktop panes
          // share the rail: a `width: 100%` pane inside `w-max` collapses.
          compareSrc && frame?.px ? 'w-max' : 'w-full',
          compareSrc ? null : 'justify-center'
        )}
      >
        <StagePane
          label={story ?? 'All'}
          showLabel={compareSrc !== null}
          src={stageSrc}
          frame={frame}
          paneKey={`${selected}:${story ?? ''}`}
        />
        {compareSrc ? (
          <StagePane
            label={compare ?? ''}
            showLabel
            src={compareSrc}
            frame={frame}
            paneKey={`${selected}:cmp:${compare ?? ''}`}
          />
        ) : null}
      </div>
    </div>
  );
}

export function Lab() {
  const initial = useMemo(() => readView(), []);
  const [selected, setSelected] = useState<string>(initial.component ?? COMPONENT_NAMES[0] ?? '');
  const [story, setStory] = useState<string | null>(initial.story);
  const [compare, setCompare] = useState<string | null>(initial.compare);
  const [states, setStates] = useState<boolean>(initial.states);
  const [filter, setFilter] = useState('');
  const [width, setWidth] = useState<WidthId>('desktop');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [preview, setPreview] = useState<LoadedPreview | null>(null);

  const { setValues } = useTheme();

  // Re-assert the lab's theme on every subject change: a preview's own ThemeProvider writes <html>.
  // `setValues({})` commits the current state, and `commit()` applies it without diffing.
  useEffect(() => {
    setValues({});
  }, [selected, setValues]);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const match = (names: readonly string[]) =>
      q ? names.filter((n) => n.toLowerCase().includes(q)) : names;
    return [
      // Screens first: a drafted screen is what someone came to iterate on.
      { label: 'Screens', names: match(SCREEN_NAMES) },
      { label: 'Components', names: match(COMPONENT_NAMES) },
    ].filter((group) => group.names.length > 0);
  }, [filter]);

  // The stage reads the same registry, so the story list needs no manifest.
  useEffect(() => {
    let live = true;
    setPreview(null);
    if (!selected) return;
    loadPreview(selected)
      .then((next) => {
        if (live && next) setPreview(next);
      })
      .catch(() => {
        // The iframe renders the real error; the shell only loses its story bar.
      });
    return () => {
      live = false;
    };
  }, [selected]);

  const pick = (name: string) => {
    setSelected(name);
    setStory(null);
    setCompare(null);
    setPreview(null);
    writeView({ component: name, story: null });
  };

  const pickStory = (name: string | null) => {
    setStory(name);
    // Clearing the left pane clears the pair — see writeView.
    if (!name) setCompare(null);
    writeView({ story: name });
  };

  /** Show one pane per forced interaction state. */
  const toggleStates = (on: boolean) => {
    setStates(on);
    // Forced states and a second story are alternative uses of the rail, not both at once.
    if (on) setCompare(null);
    writeView({ states: on, compare: on ? null : compare });
  };

  /** Toggle a second story into the split pane beside `story`. */
  const pickCompare = (name: string | null) => {
    setCompare(name);
    writeView({ compare: name });
  };

  const frame = WIDTHS.find((w) => w.value === width);
  const stories = preview?.stories ?? [];

  // Only the subject goes in the src. Both documents share storage, so the frame loads the stored
  // theme and tracks edits through `storage` (see ThemeSync in preview.tsx).
  const srcFor = useCallback(
    (which: string | null, forced?: string) => {
      const p = new URLSearchParams({ c: selected, bare: '0' });
      if (which) p.set('story', which);
      if (forced) p.set('state', forced);
      return `preview.html?${p.toString()}`;
    },
    [selected]
  );

  const stageSrc = useMemo(() => srcFor(story), [srcFor, story]);
  const compareSrc = useMemo(() => (compare ? srcFor(compare) : null), [srcFor, compare]);

  // One pane per forceable state, each its own document.
  const statePanes = useMemo(
    () => (states ? FORCEABLE_STATES.map((st) => ({ state: st, src: srcFor(story, st) })) : null),
    [states, srcFor, story]
  );

  return (
    <div className="min-h-screen bg-surface-page text-neutral-12">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border-structural bg-surface-chrome px-4 py-3">
        <span className="font-medium">Design Lab</span>
        <span className="hidden text-sm text-neutral-11 sm:inline">
          {COMPONENT_NAMES.length} components
          {SCREEN_NAMES.length
            ? ` · ${SCREEN_NAMES.length} screen${SCREEN_NAMES.length === 1 ? '' : 's'}`
            : ''}
          {stories.length ? ` · ${stories.length} in ${selected}` : ''}
        </span>
        <div className="ml-auto flex items-center gap-3">
          <SegmentedControl
            ariaLabel="Stage width"
            value={width}
            onChange={setWidth}
            options={WIDTHS.map((w) => ({ value: w.value, label: w.label }))}
          />
          <IconButton
            label={drawerOpen ? 'Hide theme controls' : 'Show theme controls'}
            icon={PanelRight}
            variant={drawerOpen ? 'solid' : 'ghost'}
            color="neutral"
            onClick={() => setDrawerOpen((open) => !open)}
          />
        </div>
      </header>

      <div className="flex">
        <nav
          className="sticky hidden w-60 shrink-0 overflow-y-auto border-r border-border-structural bg-surface-chrome p-3 md:block"
          style={{ top: HEADER_H, height: `calc(100vh - ${HEADER_H})` }}
        >
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter…"
            aria-label="Filter components"
            scale="sm"
          />
          {groups.map((group) => (
            <section key={group.label} className="mt-4">
              <h2 className="px-3 pb-1 text-xs font-medium tracking-wide text-neutral-11 uppercase">
                {group.label}
              </h2>
              <ul className="grid gap-0.5">
                {group.names.map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      onClick={() => pick(name)}
                      aria-current={name === selected ? 'true' : undefined}
                      className={`w-full rounded-control px-3 py-1.5 text-left text-sm transition-colors ${
                        name === selected
                          ? 'bg-primary-9 text-primary-foreground'
                          : 'text-neutral-11 hover:bg-surface-control hover:text-neutral-12'
                      }`}
                    >
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>

        <main className="min-w-0 flex-1 p-6">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h1 className="text-heading">{selected}</h1>
            {stories.length > 1 ? (
              <StoryBar
                stories={stories.map((st) => st.name)}
                story={story}
                compare={compare}
                states={states}
                onPickStory={pickStory}
                onPickCompare={pickCompare}
                onToggleStates={toggleStates}
              />
            ) : null}
          </div>

          <StageArea
            frame={frame}
            stageSrc={stageSrc}
            compareSrc={compareSrc}
            statePanes={statePanes}
            story={story}
            compare={compare}
            selected={selected}
          />
        </main>

        {drawerOpen ? (
          <aside
            className="sticky w-80 shrink-0 overflow-y-auto border-l border-border-structural bg-surface-chrome p-4"
            style={{ top: HEADER_H, height: `calc(100vh - ${HEADER_H})` }}
          >
            <ThemeDrawer />
          </aside>
        ) : null}
      </div>
    </div>
  );
}
