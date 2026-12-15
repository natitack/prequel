import { useEffect, useState, type ReactNode } from 'react';
import Brain from 'lucide-react/dist/esm/icons/brain.mjs';
import Maximize2 from 'lucide-react/dist/esm/icons/maximize-2.mjs';
import Minimize2 from 'lucide-react/dist/esm/icons/minimize-2.mjs';
import Paperclip from 'lucide-react/dist/esm/icons/paperclip.mjs';
import SendHorizontal from 'lucide-react/dist/esm/icons/send-horizontal.mjs';
import SquareSlash from 'lucide-react/dist/esm/icons/square-slash.mjs';
import Wrench from 'lucide-react/dist/esm/icons/wrench.mjs';
import {
  Chip,
  DockedSheet,
  IconButton,
  Menu,
  Textarea,
  cn,
  useBreakpoint,
  type DockedSheetSnapPoint,
} from '@workers/react-ui';

import type { PreviewMeta } from '../src/registry';

export const meta: PreviewMeta = {
  layout: 'single',
  primaryStory: 'Composer',
  minHeight: 640,
};

// A docked sheet is in the page's flow, so each story frames it at the foot of
// a column of fixed height: the thread above gives way as the sheet grows.

// A message composer's snaps: the message alone, then with its options, then tall.
const SNAPS: DockedSheetSnapPoint[] = [
  { id: 'compact', label: 'Message only' },
  { id: 'options', label: 'Message and options' },
  { id: 'tall', label: 'Tall message box', height: 'min(70dvh, 40rem)' },
];

const FREE_SNAPS: DockedSheetSnapPoint[] = [
  ...SNAPS.slice(0, 2),
  { id: 'tall', label: 'Tall message box', free: true, height: 'min(70dvh, 40rem)' },
];

const THREAD = [
  'Can you plan a three-week taper before a marathon?',
  'Here is a taper that keeps intensity and cuts volume by about a fifth each week…',
  'And what should the last long run be?',
  'Twelve to fourteen miles, three weeks out, at an easy pace.',
];

function Column({ width, children }: { width: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex h-[600px] flex-col overflow-hidden rounded-surface border border-border-structural bg-surface-page',
        width
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {THREAD.map((text, index) => (
          <p
            key={text}
            className={
              index % 2 === 0
                ? 'max-w-[80%] self-end rounded-surface bg-surface-control px-3 py-2 text-sm text-neutral-12'
                : 'max-w-[90%] text-sm text-neutral-12'
            }
          >
            {text}
          </p>
        ))}
      </div>
      {children}
    </div>
  );
}

const REASONING = ['Off', 'Low', 'Medium', 'High'];

/**
 * The chips under the field, as chat draws them: one row from `md`, where the model's name gives
 * way before any other chip does.
 */
function Options({
  model,
  skills,
  tall,
  onToggleTall,
}: {
  model: string;
  skills: boolean;
  tall: boolean;
  onToggleTall: () => void;
}) {
  const [reasoning, setReasoning] = useState('Medium');
  return (
    <div
      role="group"
      aria-label="Message options"
      className="flex min-w-0 flex-wrap items-center gap-2 md:flex-nowrap"
    >
      <div className="flex min-w-0 flex-[1_1_10rem] items-center md:flex-initial">
        <Chip chevron aria-label={`Model, ${model}`} className="w-full max-w-full md:max-w-56">
          <span className="min-w-0 flex-1 truncate text-start">{model}</span>
        </Chip>
      </div>
      <Menu>
        <Menu.Trigger>
          <Chip icon={Brain} chevron aria-label={`Reasoning, ${reasoning}`}>
            {reasoning}
          </Chip>
        </Menu.Trigger>
        <Menu.Content side="top" align="start">
          <Menu.RadioGroup value={reasoning} onValueChange={(value) => setReasoning(String(value))}>
            {REASONING.map((level) => (
              <Menu.RadioItem key={level} value={level}>
                {level}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu>
      <Chip icon={Wrench} chevron aria-label="Tools, 2 of 3 on">
        Tools <span className="tabular-nums">2</span>
      </Chip>
      {skills && (
        <Chip icon={SquareSlash} chevron>
          Skill
        </Chip>
      )}
      <IconButton
        variant="ghost"
        color="neutral"
        size="sm"
        label={tall ? 'Shrink the message box' : 'Expand the message box'}
        icon={tall ? Minimize2 : Maximize2}
        onClick={onToggleTall}
        className="ms-auto shrink-0"
      />
    </div>
  );
}

const LONG_DRAFT = Array.from(
  { length: 30 },
  (_, line) => `Line ${line + 1} of a long draft that keeps on going.`
).join('\n');

/** The send button's height, which the paperclip in the field takes too: chat's own. */
const BUTTON_HEIGHT =
  '[--composer-button:2.75rem] md:[--composer-button:calc(1.5rem+2*var(--density-pad-input-y)+2px)] pointer-coarse:[--composer-button:2.75rem]';

function ComposerDemo({
  initial,
  draft = '',
  snapPoints = SNAPS,
  width = 'w-full max-w-3xl',
  model = 'Claude Sonnet 4.5',
  skills = false,
}: {
  initial?: string;
  draft?: string;
  snapPoints?: DockedSheetSnapPoint[];
  width?: string;
  model?: string;
  skills?: boolean;
}) {
  const isDesktop = useBreakpoint('md');
  // A desktop rests with its options; a phone on the field alone, its handle opening them.
  const rest = isDesktop ? 'options' : 'compact';
  const [snap, setSnap] = useState(initial ?? rest);
  const [text, setText] = useState(draft);
  useEffect(() => {
    if (initial === undefined) setSnap((now) => (now === 'tall' ? now : rest));
  }, [rest, initial]);

  return (
    <Column width={width}>
      <DockedSheet
        snapPoints={snapPoints}
        snap={snap}
        onSnapChange={setSnap}
        rest={rest}
        handleLabel="Message box size"
      >
        {({ snap: shown }) => {
          const tall = shown === 'tall';
          return (
            <form
              aria-label="Write a message"
              className={cn(
                'mx-auto flex min-h-0 w-full max-w-3xl flex-auto flex-col gap-2 px-4 pt-5 pb-3',
                BUTTON_HEIGHT
              )}
              onSubmit={(event) => {
                event.preventDefault();
                setSnap(rest);
              }}
            >
              <div className="flex min-h-0 flex-auto items-end gap-2">
                <label htmlFor="preview-message" className="sr-only">
                  Message
                </label>
                <Textarea
                  id="preview-message"
                  autoResize
                  rows={1}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Escape' || !tall || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    setSnap(rest);
                  }}
                  placeholder="Message…"
                  className="min-h-11 min-w-0 flex-1 self-stretch overflow-y-auto pe-[var(--composer-button)] md:min-h-10 pointer-coarse:min-h-11"
                />
                <IconButton
                  type="button"
                  variant="ghost"
                  color="neutral"
                  label="Attach files"
                  icon={Paperclip}
                  className="relative -ms-[calc(var(--composer-button)+0.5rem)] shrink-0 md:min-h-[var(--composer-button)] md:min-w-[var(--composer-button)]"
                />
                <IconButton
                  type="submit"
                  label="Send message"
                  text="Send"
                  icon={SendHorizontal}
                  className="shrink-0 md:min-h-[var(--composer-button)]"
                />
              </div>
              <DockedSheet.Reveal at="options">
                <Options
                  model={model}
                  skills={skills}
                  tall={tall}
                  onToggleTall={() => setSnap(tall ? rest : 'tall')}
                />
              </DockedSheet.Reveal>
            </form>
          );
        }}
      </DockedSheet>
    </Column>
  );
}

/**
 * A message composer as chat draws it. A desktop rests on the field and its
 * chips; a phone on the field alone, and the sliders before the field show or
 * hide the chips, which is where it rests next. A tap on the handle, Enter or
 * Space goes a snap up from rest and back, and Escape goes back to rest. Drag
 * the handle: the content rides the edge as one pane and the chips are
 * uncovered from below. The arrow keys, Home and End step.
 */
export function Composer() {
  return <ComposerDemo />;
}

/**
 * The column chat leaves at 1280px with both rails docked, 608px, and every
 * chip it can show: they hold one row, a long model name giving way first.
 */
export function BesideDetails() {
  return (
    <ComposerDemo
      width="w-[608px] max-w-full"
      model="Qwen3 235B A22B Thinking 2507, extended"
      skills
    />
  );
}

/** Resting with the chips showing: the second snap. */
export function WithOptions() {
  return <ComposerDemo initial="options" />;
}

/**
 * The tall snap at its height, the field filling it. A tap on the handle, or
 * Escape in the field, goes back to rest.
 */
export function Tall() {
  return <ComposerDemo initial="tall" />;
}

/**
 * A free last snap: a release above the chips stays where it lets go, and a
 * key opens it at its height or where a drag last left it.
 */
export function FreeHeight() {
  return <ComposerDemo snapPoints={FREE_SNAPS} />;
}

/** A long draft: the field grows with it until the sheet meets its room, then scrolls. */
export function LongDraft() {
  return <ComposerDemo initial="options" draft={LONG_DRAFT} />;
}
