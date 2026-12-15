/** A file as a tile, for a grid or a rail, and as a row: its face, its name, its one menu. */

import { type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Check, EllipsisVertical, SquareCheck, type LucideIcon } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { Checkbox } from '../components/Checkbox';
import { IconButton } from '../components/IconButton';
import { Menu } from '../components/Menu';
import { Thumbnail } from '../components/Thumbnail';
import { usePress } from '../hooks/usePress';
import { cn } from '../lib/cn';
import { useVectorPicture } from './hooks';
import { fileIcon } from './fileIcons';
import { fileExtension, fileKind, type FileItem } from './model';

// A revealed file: a tint and a ring that fade when it lets go, at once with reduced motion.
const REVEALED = [
  'transition-[background-color,box-shadow] motion-reduce:transition-none',
  'data-[revealed]:bg-primary-3 data-[revealed]:ring-2 data-[revealed]:ring-primary-8',
];

export const fileTileVariants = cva(
  [
    'group/tile relative min-w-0 rounded-control select-none [-webkit-touch-callout:none]',
    REVEALED,
  ],
  {
    variants: {
      /** A grid's tile off the screen costs no layout until it is near. */
      offscreen: {
        skip: '[contain-intrinsic-size:auto_9rem] [content-visibility:auto]',
        draw: '',
      },
    },
    defaultVariants: { offscreen: 'draw' },
  }
);

export const fileRowVariants = cva(
  [
    'group/tile relative flex min-w-0 items-center gap-1 rounded-control select-none',
    '[-webkit-touch-callout:none] [content-visibility:auto]',
    REVEALED,
    'data-[revealed]:ring-inset',
  ],
  {
    variants: {
      selected: {
        true: 'bg-primary-3',
        false: 'hover:bg-surface-control',
      },
      /** `compact` sits beside other things, as a reply's files do: a smaller face and row. */
      density: {
        regular: '[contain-intrinsic-size:auto_4.5rem]',
        compact: '[contain-intrinsic-size:auto_3rem]',
      },
    },
    defaultVariants: { selected: false, density: 'regular' },
  }
);

/** What a list's files can do and how each is drawn: the same for a tile and a row. */
export interface FilePartsProps<T extends FileItem> {
  /** A raster picture's small copy. */
  thumbnailOf?: (file: T) => string | undefined;
  /** An SVG's own address, fetched and drawn as a picture when it nears the screen. */
  vectorOf?: (file: T) => string | undefined;
  /** What a file reads as; its file name by default. */
  nameOf?: (file: T) => string;
  /** The items of a file's menu, for `Menu.Content`. */
  renderActions?: (file: T) => ReactNode;
  onOpen: (file: T) => void;
  /** Absent, nothing can be selected; present, every file's menu starts with Select. */
  selection?: {
    selecting: boolean;
    isSelected: (file: T) => boolean;
    onToggle: (file: T) => void;
    onExtend: (file: T) => void;
  };
}

export function FileFace<T extends FileItem>({
  file,
  thumbnailOf,
  vectorOf,
  labelled = false,
  checked = false,
  gone = false,
  badge: Badge,
  className,
}: {
  file: T;
  /** Says the extension under the glyph, for a face large enough to hold it. */
  labelled?: boolean;
  /** Where the checkboxes fold away, below `md` and on a coarse pointer, a selection shows here. */
  checked?: boolean;
  /** No longer there to draw: its glyph, faded, and nothing asked of a server. */
  gone?: boolean;
  badge?: LucideIcon;
  className?: string;
} & Pick<FilePartsProps<T>, 'thumbnailOf' | 'vectorOf'>) {
  const kind = fileKind(file.path);
  const [node, setNode] = useState<Element | null>(null);
  const vector = useVectorPicture(kind === 'vector' && !gone ? vectorOf?.(file) : undefined, node);
  const src = gone ? undefined : kind === 'vector' ? (vector ?? undefined) : thumbnailOf?.(file);
  const extension = fileExtension(file.path);
  const drawsPicture = kind === 'picture' || kind === 'vector';
  return (
    <span ref={kind === 'vector' ? setNode : undefined} className={cn('relative block', className)}>
      {/* Cropped like a phone's gallery; the viewer shows it whole. A sticker keeps its edges. */}
      <Thumbnail
        src={src}
        fit={kind === 'vector' ? 'contain' : 'cover'}
        fallback={fileIcon(file.path)}
        className={cn('size-full', gone && 'opacity-60')}
      />
      {Badge && (
        <span
          aria-hidden
          className="absolute end-0.5 bottom-0.5 grid size-5 place-items-center rounded-control bg-surface-page text-neutral-12 shadow-sm ring-1 ring-border-structural"
        >
          <Badge className="size-3" />
        </span>
      )}
      {labelled && !drawsPicture && extension !== '' && (
        <span
          aria-hidden
          className="absolute inset-x-0 bottom-1 truncate px-1 text-center text-xs text-neutral-11 uppercase"
        >
          {extension}
        </span>
      )}
      {checked && (
        <span
          aria-hidden
          className="absolute inset-0 flex items-center justify-center bg-primary-9 text-primary-foreground opacity-90 md:hidden pointer-coarse:flex"
        >
          <Check className="size-6" />
        </span>
      )}
    </span>
  );
}

function FileMenu({
  label,
  onSelect,
  children,
}: {
  label: string;
  onSelect?: () => void;
  children: ReactNode;
}) {
  return (
    <Menu>
      <Menu.Trigger>
        <IconButton
          variant="ghost"
          color="neutral"
          size="sm"
          icon={EllipsisVertical}
          label={label}
        />
      </Menu.Trigger>
      <Menu.Content>
        {onSelect && (
          <>
            <Menu.Item onClick={onSelect}>
              <SquareCheck className="size-4 shrink-0" aria-hidden />
              Select
            </Menu.Item>
            {children !== null && children !== undefined && <Menu.Separator />}
          </>
        )}
        {children}
      </Menu.Content>
    </Menu>
  );
}

interface FilePartProps<T extends FileItem> extends FilePartsProps<T> {
  file: T;
  /** A line under the name: its size, how old it is, or where it is. */
  meta?: string;
  /** Shown to someone who asked where it is: highlighted, and the first to take focus. */
  revealed?: boolean;
}

function SelectBox<T extends FileItem>({
  file,
  name,
  selection,
  className,
}: {
  file: T;
  name: string;
  selection: NonNullable<FilePartsProps<T>['selection']>;
  className?: string;
}) {
  const id = useId();
  return (
    <span className={className}>
      <label htmlFor={id} className="sr-only">
        {`Select ${name}`}
      </label>
      <Checkbox
        id={id}
        size="sm"
        checked={selection.isSelected(file)}
        onCheckedChange={() => selection.onToggle(file)}
      />
    </span>
  );
}

/**
 * Starting a selection draws its bar, which moves the list under the finger, so the click that ends
 * the press would land on whatever is there now. Armed when the finger lifts, and gone soon after.
 */
function swallowClickAfterRelease() {
  const swallow = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  document.addEventListener(
    'pointerup',
    () => {
      document.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => document.removeEventListener('click', swallow, true), 400);
    },
    { capture: true, once: true }
  );
}

function usePartPress<T extends FileItem>(
  file: T,
  onOpen: (file: T) => void,
  selection: FilePartsProps<T>['selection']
) {
  const shifted = useRef(false);
  const press = usePress({
    axis: 'none',
    onTap: () => {
      if (shifted.current && selection) selection.onExtend(file);
      else if (selection?.selecting) selection.onToggle(file);
      else onOpen(file);
    },
    onHold: selection
      ? () => {
          swallowClickAfterRelease();
          selection.onToggle(file);
        }
      : undefined,
  });
  return {
    ...press,
    onPointerDownCapture: (event: PointerEvent<HTMLElement>) => {
      shifted.current = event.shiftKey;
    },
  };
}

/**
 * What a tile and a row share. Select in a file's menu starts a selection, which takes the menu's
 * trigger away, so focus then lands on the file, now a toggle, rather than falling to the page.
 */
function usePart<T extends FileItem>({
  file,
  nameOf,
  onOpen,
  selection,
  renderActions,
}: Pick<FilePartProps<T>, 'file' | 'nameOf' | 'onOpen' | 'selection' | 'renderActions'>) {
  const name = nameOf?.(file) ?? file.path.slice(file.path.lastIndexOf('/') + 1);
  const selected = selection?.isSelected(file) ?? false;
  const selecting = selection?.selecting === true;
  const press = usePartPress(file, onOpen, selection);
  const button = useRef<HTMLButtonElement | null>(null);
  const chose = useRef(false);
  useEffect(() => {
    if (!chose.current || !selected) return;
    chose.current = false;
    button.current?.focus();
  }, [selected]);
  const select = selection
    ? () => {
        chose.current = true;
        selection.onToggle(file);
      }
    : undefined;
  return {
    name,
    selected,
    selecting,
    select,
    menu: (renderActions !== undefined || selection !== undefined) && !selecting,
    button: {
      ref: button,
      type: 'button' as const,
      ...press,
      'aria-label': selecting ? `Select ${name}` : `Open ${name}`,
      ...(selecting ? { 'aria-pressed': selected } : {}),
    },
  };
}

/** A square face with the name under it; a checkbox and a menu show on hover or focus. */
export function FileTile<T extends FileItem>({
  file,
  meta,
  thumbnailOf,
  vectorOf,
  nameOf,
  renderActions,
  onOpen,
  selection,
  revealed = false,
  offscreen,
  className,
}: FilePartProps<T> & { offscreen?: 'skip' | 'draw'; className?: string }) {
  const { name, selected, selecting, select, menu, button } = usePart({
    file,
    nameOf,
    onOpen,
    selection,
    renderActions,
  });
  // Not even in the page on touch, where an invisible control would catch a tap on the picture.
  const reveal =
    'hidden opacity-0 transition-opacity group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 [@media(hover:hover)]:flex';
  // With no hover to find it by, the menu stays at the end of the name instead.
  const besideName = menu && 'pointer-coarse:pe-8';
  return (
    <div
      data-revealed={revealed || undefined}
      className={cn(fileTileVariants({ offscreen }), className)}
    >
      <button
        {...button}
        data-autofocus={revealed || undefined}
        className="block w-full min-w-0 rounded-control text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8 group-data-[revealed]/tile:focus-visible:ring-0"
      >
        <FileFace
          file={file}
          thumbnailOf={thumbnailOf}
          vectorOf={vectorOf}
          labelled
          checked={selected}
          className={cn(
            'aspect-square w-full overflow-hidden rounded-control transition-shadow',
            selected
              ? 'ring-2 ring-primary-8'
              : '[@media(hover:hover)]:group-hover/tile:ring-2 [@media(hover:hover)]:group-hover/tile:ring-border-interactive'
          )}
        />
        <span
          className={cn(
            'mt-1 line-clamp-2 text-xs text-neutral-12 [overflow-wrap:anywhere]',
            besideName
          )}
          title={name}
        >
          {name}
        </span>
        {meta !== undefined && (
          <span className={cn('block truncate text-xs text-neutral-11', besideName)}>{meta}</span>
        )}
      </button>
      {selection && (
        <SelectBox
          file={file}
          name={name}
          selection={selection}
          className={cn(
            'absolute start-1 top-1 rounded-control bg-surface-page',
            selecting || selected ? 'max-md:sr-only md:flex pointer-coarse:sr-only' : reveal
          )}
        />
      )}
      {menu && (
        <span
          className={cn(
            'absolute end-0.5 top-0.5 rounded-control bg-surface-page',
            reveal,
            'pointer-coarse:top-auto pointer-coarse:bottom-0 pointer-coarse:end-0 pointer-coarse:flex pointer-coarse:bg-transparent pointer-coarse:opacity-100'
          )}
        >
          <FileMenu label={`Actions for ${name}`} onSelect={select}>
            {renderActions?.(file)}
          </FileMenu>
        </span>
      )}
    </div>
  );
}

export interface FileRowLook {
  density?: 'regular' | 'compact';
  /** What happened to it, as a glyph on the corner of its face; the line under its name says it. */
  badge?: LucideIcon;
  /** `gone`: no longer there to open as it was, so it is drawn faded, from its glyph. */
  tone?: 'gone';
}

/** A small face, the name and a line under it, and its menu at the end. */
export function FileRow<T extends FileItem>({
  file,
  meta,
  thumbnailOf,
  vectorOf,
  nameOf,
  renderActions,
  onOpen,
  selection,
  revealed = false,
  density = 'regular',
  badge,
  tone,
  className,
}: FilePartProps<T> & FileRowLook & { className?: string }) {
  const { name, selected, selecting, select, menu, button } = usePart({
    file,
    nameOf,
    onOpen,
    selection,
    renderActions,
  });
  const compact = density === 'compact';
  return (
    <div
      data-marked={selected || undefined}
      data-revealed={revealed || undefined}
      className={cn(fileRowVariants({ selected, density }), className)}
    >
      {selection && (
        <SelectBox
          file={file}
          name={name}
          selection={selection}
          className={cn(
            'flex shrink-0 max-md:[&:not(:focus-within)]:sr-only md:ps-1',
            'pointer-coarse:[&:not(:focus-within)]:sr-only',
            !selecting &&
              !selected &&
              'md:opacity-0 md:group-focus-within/tile:opacity-100 md:group-hover/tile:opacity-100'
          )}
        />
      )}
      <button
        {...button}
        data-autofocus={revealed || undefined}
        className={cn(
          'flex min-w-0 flex-1 items-center rounded-control text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-8 group-data-[revealed]/tile:focus-visible:ring-0',
          compact ? 'min-h-12 gap-2.5 py-1' : 'min-h-[4.5rem] gap-3 py-2 md:min-h-16'
        )}
      >
        <FileFace
          file={file}
          thumbnailOf={thumbnailOf}
          vectorOf={vectorOf}
          checked={selected}
          gone={tone === 'gone'}
          badge={badge}
          className={cn(
            'shrink-0 overflow-hidden rounded-surface',
            compact ? 'size-10' : 'size-14 md:size-12'
          )}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={cn(
              compact
                ? 'truncate text-sm'
                : 'line-clamp-2 text-base [overflow-wrap:anywhere] md:text-sm',
              tone === 'gone' ? 'text-neutral-11' : 'text-neutral-12'
            )}
            title={name}
          >
            {name}
          </span>
          {meta !== undefined && (
            <span
              className={cn(
                'truncate tabular-nums text-neutral-11',
                compact ? 'text-xs' : 'text-sm md:text-xs'
              )}
            >
              {meta}
            </span>
          )}
        </span>
      </button>
      {menu && (
        <FileMenu label={`Actions for ${name}`} onSelect={select}>
          {renderActions?.(file)}
        </FileMenu>
      )}
    </div>
  );
}
