/**
 * Sortable table. Below `md` it is a summary grid: one row per record, columns aligned under one
 * header, the rest on expand. Row height and cell padding come from the density custom properties.
 */

import {
  Fragment,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useId,
  useState,
} from 'react';
import { ChevronUp, ChevronDown, ChevronRight } from 'lucide-react';
import { cva } from 'class-variance-authority';
import { cn } from '../lib/cn';
import { chipVariants } from './Chip';
import { ScrollRail } from './ScrollRail';
import { Spinner } from './Spinner';

export const dataTableContainerVariants = cva(['overflow-x-auto font-sans']);

export const dataTableVariants = cva(['w-full border-collapse']);

export const dataTableTheadVariants = cva(['bg-surface-chrome border-b border-border-structural'], {
  variants: {
    sticky: {
      true: 'sticky top-0 z-10',
      false: '',
    },
  },
  defaultVariants: {
    sticky: false,
  },
});

export const dataTableHeaderCellVariants = cva(
  ['px-4 text-left text-xs font-semibold text-neutral-11 uppercase tracking-wider'],
  {
    variants: {
      sortable: {
        true: 'cursor-pointer select-none hover:bg-surface-control transition-colors',
        false: '',
      },
    },
    defaultVariants: {
      sortable: false,
    },
  }
);

export const dataTableBodyVariants = cva(['bg-surface-page divide-y divide-border-structural']);

export const dataTableRowVariants = cva([''], {
  variants: {
    clickable: {
      // The container scrolls sideways, which would clip an outer ring.
      true: [
        'cursor-pointer hover:bg-surface-chrome transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-8',
      ],
      false: '',
    },
  },
  defaultVariants: {
    clickable: false,
  },
});

// Every cell gets `tabular-nums`: it only affects digits, and it is what aligns a column.
export const dataTableCellVariants = cva([
  'px-4 text-sm text-neutral-12 whitespace-nowrap tabular-nums',
]);

// `mobile="summary"` is a subgrid of one grid, so each column's values align record to record.
// A flex row per record would size each cell to its own content and align nothing.

export const dataTableSummaryListVariants = cva([
  'md:hidden grid gap-x-2 divide-y divide-border-structural font-sans',
]);

export const dataTableSummaryHeaderVariants = cva([
  'col-span-full grid grid-cols-subgrid items-end px-1',
  'text-xs font-semibold uppercase tracking-wider text-neutral-11',
]);

export const dataTableSummaryRowVariants = cva([
  // A cell wraps rather than truncating, so a record's first lines read across as one line.
  'grid grid-cols-subgrid min-h-11 items-start px-1 py-3 text-left text-sm',
  'transition-colors hover:bg-surface-chrome',
  'rounded-control',
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
]);

export const dataTableSummaryDetailVariants = cva([
  'col-span-full grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-1 pb-3',
]);

export const dataTableSortBarVariants = cva(['pb-2']);

// A sort key outside the header row takes `Chip`'s own classes, so it matches the chips.
export const dataTableSortChipVariants = chipVariants;

export const dataTableMobileCardVariants = cva(
  ['bg-surface-page border border-border-structural rounded-surface p-4'],
  {
    variants: {
      clickable: {
        true: [
          'cursor-pointer hover:bg-surface-chrome hover:border-border-interactive transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
        ],
        false: '',
      },
    },
    defaultVariants: {
      clickable: false,
    },
  }
);

export type SortDirection = 'asc' | 'desc' | null;

/** A column's narrow-screen importance. `detail` is behind the disclosure, never deleted. */
export type ColumnRole = 'primary' | 'secondary' | 'detail';

export type DataTableMobileMode = 'summary' | 'cards' | 'scroll';

export interface ColumnDef<T> {
  key: string;
  header: string;
  width?: string;
  sortable?: boolean;
  render?: (row: T) => ReactNode;
  accessor?: (row: T) => string | number;
  /** Exactly one `primary`; up to two `secondary` columns ride along in the summary row. */
  role?: ColumnRole;
  /** @deprecated Use `role: 'detail'`; `role` wins if both are set. */
  mobileHide?: boolean;
}

/** Secondary columns that fit in a summary row before the rest move behind the disclosure. */
const SUMMARY_SECONDARY_LIMIT = 2;

/**
 * Each column's narrow-screen role. With no `primary`, the first non-detail column is promoted.
 */
export function resolveColumnRoles<T>(columns: ColumnDef<T>[]): ColumnRole[] {
  const declared = columns.map(
    (col) => col.role ?? (col.mobileHide === true ? 'detail' : undefined)
  );
  const inferredPrimary = declared.includes('primary')
    ? -1
    : declared.findIndex((role) => role !== 'detail');
  return declared.map(
    (role, index) => role ?? (index === inferredPrimary ? 'primary' : 'secondary')
  );
}

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  loading?: boolean;
  /** With it, every row is a keyboard stop that Enter and Space open. */
  onRowClick?: (row: T) => void;
  /** Accessible name of opening a row, read only with `onRowClick`. */
  rowLabel?: (row: T) => string;
  mobileCardRender?: (row: T) => ReactNode;
  emptyState?: ReactNode;
  stickyHeader?: boolean;
  /** How it presents below `md`: `summary` (default), `cards` (costly in height), or `scroll`. */
  mobile?: DataTableMobileMode;
  compactMobile?: boolean;
  className?: string;
}

// Rows and cells read the density tokens that `applyTheme` writes at `:root`.
const rowStyle: CSSProperties = { height: 'var(--density-row-height)' };
const cellStyle: CSSProperties = { padding: 'var(--density-pad-input)' };
const headerCellStyle: CSSProperties = { padding: 'var(--density-pad-input)' };

const CONTROLS = 'a[href], button, input, select, textarea, [role="button"], [tabindex]';

/** The click landed on a control inside the row, not on the row itself. */
function insideControl(event: MouseEvent<HTMLElement>): boolean {
  const control = event.target instanceof Element ? event.target.closest(CONTROLS) : null;
  return control !== null && control !== event.currentTarget;
}

export function DataTable<T>({
  data,
  columns,
  loading = false,
  onRowClick,
  rowLabel,
  mobileCardRender,
  emptyState,
  stickyHeader = false,
  mobile,
  compactMobile = false,
  className,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);
  const [expandedRows, setExpandedRows] = useState<ReadonlySet<number>>(() => new Set());
  const detailIdPrefix = useId();

  // The default is `summary`: a `cards` phone view showed less data in more height.
  // `mobile` wins; `compactMobile` is the deprecated spelling of `scroll`.
  const mobileMode: DataTableMobileMode = mobile ?? (compactMobile ? 'scroll' : 'summary');
  const roles = resolveColumnRoles(columns);

  const toggleRow = (index: number) => {
    setExpandedRows((previous) => {
      const next = new Set(previous);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  };

  // A control inside a cell keeps its own click, Enter and Space; the row does not take them.
  const openerProps = (row: T) =>
    onRowClick
      ? {
          tabIndex: 0,
          'aria-label': rowLabel?.(row),
          onClick: (event: MouseEvent<HTMLElement>) => {
            if (!insideControl(event)) onRowClick(row);
          },
          onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
            if (event.target !== event.currentTarget) return;
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            onRowClick(row);
          },
        }
      : {};

  const handleSort = (column: ColumnDef<T>) => {
    if (!column.sortable) return;

    const key = column.key;

    if (sortKey === key) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else if (sortDirection === 'desc') {
        setSortKey(null);
        setSortDirection(null);
      }
    } else {
      setSortKey(key);
      setSortDirection('asc');
    }
  };

  const sortedData =
    sortKey && sortDirection
      ? [...data].sort((a, b) => {
          const column = columns.find((col) => col.key === sortKey);
          if (!column || !column.accessor) return 0;

          const aVal = column.accessor(a);
          const bVal = column.accessor(b);

          if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
          if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
          return 0;
        })
      : data;

  const getSortIcon = (column: ColumnDef<T>) => {
    if (!column.sortable) return null;

    const isActive = sortKey === column.key;
    const iconClass = cn(
      'w-4 h-4 transition-colors',
      isActive ? 'text-primary-11' : 'text-neutral-9'
    );

    if (isActive && sortDirection === 'asc') {
      return <ChevronUp className={iconClass} />;
    }
    if (isActive && sortDirection === 'desc') {
      return <ChevronDown className={iconClass} />;
    }
    return <ChevronUp className={cn(iconClass, 'opacity-40')} />;
  };

  const renderCellContent = (row: T, column: ColumnDef<T>): ReactNode => {
    if (column.render) {
      return column.render(row);
    }
    if (column.accessor) {
      return String(column.accessor(row));
    }
    const value = (row as Record<string, unknown>)[column.key];
    return value !== null && value !== undefined ? String(value) : null;
  };

  if (loading) {
    return (
      <div className={cn('flex items-center justify-center py-12', className)}>
        <Spinner size="lg" />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className={cn(className)}>
        {emptyState ?? (
          <div className="text-center py-12">
            <p className="text-neutral-11">No data to display</p>
          </div>
        )}
      </div>
    );
  }

  const renderMobileCards = () => (
    <div className="md:hidden space-y-3 font-sans">
      {sortedData.map((row, index) => (
        <div
          key={index}
          {...openerProps(row)}
          role={onRowClick ? 'button' : undefined}
          className={cn(dataTableMobileCardVariants({ clickable: Boolean(onRowClick) }))}
        >
          {mobileCardRender ? (
            mobileCardRender(row)
          ) : (
            <div className="space-y-2">
              {columns
                .filter((_col, index) => roles[index] !== 'detail')
                .map((column) => (
                  <div key={column.key}>
                    <span className="text-xs font-medium text-neutral-11 uppercase">
                      {column.header}
                    </span>
                    <div className="text-neutral-12 mt-1">{renderCellContent(row, column)}</div>
                  </div>
                ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const primaryColumn = columns[roles.indexOf('primary')] ?? columns[0];
  const secondaryColumns = columns
    .filter((_col, index) => roles[index] === 'secondary')
    .slice(0, SUMMARY_SECONDARY_LIMIT);
  // Hidden secondaries and details go behind the disclosure: no column is dropped by width.
  const detailColumns = columns.filter(
    (col) => col !== primaryColumn && !secondaryColumns.includes(col)
  );
  const summaryColumns = [primaryColumn, ...secondaryColumns];
  // The primary takes the leftover width; a secondary is as wide as its widest value, up to 30%.
  // The last track is the disclosure, a target of its own.
  const summaryTracks = [
    'minmax(0, 1fr)',
    ...secondaryColumns.map(() => 'fit-content(30%)'),
    onRowClick ? '2.75rem' : '1rem',
  ].join(' ');

  const renderSummaryHeader = () => (
    <div
      className={cn(
        dataTableSummaryHeaderVariants(),
        stickyHeader && 'sticky top-0 z-10 bg-surface-page'
      )}
    >
      {summaryColumns.map((column) => {
        if (!column.sortable) {
          return (
            <span key={column.key} className="flex min-h-11 min-w-0 items-center wrap-anywhere">
              {column.header}
            </span>
          );
        }
        // The header is the sort control, as the desktop `<th>` is, and calls `handleSort`.
        const isActive = sortKey === column.key;
        return (
          <button
            key={column.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => handleSort(column)}
            className={cn(
              'flex min-h-11 min-w-0 items-center gap-1 text-left uppercase wrap-anywhere',
              'rounded-control transition-colors hover:text-neutral-12',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary-8',
              isActive && 'text-primary-11'
            )}
          >
            {column.header}
            {getSortIcon(column)}
          </button>
        );
      })}
      <span aria-hidden />
    </div>
  );

  const renderSummaryRow = (row: T, index: number) => {
    const isExpanded = expandedRows.has(index);
    const detailId = `${detailIdPrefix}-detail-${index}`;
    // The chevron swaps rather than rotates: rule 5 bars state-driven transforms.
    const Chevron = isExpanded ? ChevronDown : ChevronRight;
    const chevron = <Chevron className="mt-0.5 h-4 w-4 shrink-0 text-neutral-9" aria-hidden />;

    // `wrap-anywhere` lets an unbroken value wrap inside its track, not widen it.
    const summaryCells = summaryColumns.map((column, position) => (
      <span
        key={column.key}
        className={cn(
          'min-w-0 tabular-nums wrap-anywhere',
          position === 0 ? 'text-neutral-12' : 'text-neutral-11'
        )}
      >
        {renderCellContent(row, column)}
      </span>
    ));

    return (
      <div key={index} className="col-span-full grid grid-cols-subgrid">
        {onRowClick ? (
          // Opening and expanding are two intents, so they get two 44px targets.
          <>
            <button
              type="button"
              aria-label={rowLabel?.(row)}
              onClick={() => onRowClick(row)}
              className={cn(dataTableSummaryRowVariants(), 'col-[1/-2]')}
            >
              {summaryCells}
            </button>
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-controls={detailId}
              aria-label={isExpanded ? 'Hide details' : 'Show details'}
              onClick={() => toggleRow(index)}
              className={cn(dataTableSummaryRowVariants(), 'flex justify-center')}
            >
              {chevron}
            </button>
          </>
        ) : (
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-controls={detailId}
            onClick={() => toggleRow(index)}
            className={cn(dataTableSummaryRowVariants(), 'col-span-full')}
          >
            {summaryCells}
            {chevron}
          </button>
        )}
        {isExpanded && (
          <dl id={detailId} className={cn(dataTableSummaryDetailVariants())}>
            {detailColumns.map((column) => (
              <Fragment key={column.key}>
                <dt className="text-xs uppercase tracking-wider text-neutral-11">
                  {column.header}
                </dt>
                <dd className="min-w-0 text-sm tabular-nums text-neutral-12 wrap-anywhere">
                  {renderCellContent(row, column)}
                </dd>
              </Fragment>
            ))}
          </dl>
        )}
      </div>
    );
  };

  // A sortable column with no label in the header still sorts, from a chip of its own.
  const offHeaderSortable = columns.filter((col) => col.sortable && !summaryColumns.includes(col));

  const renderOffHeaderSorts = () => (
    <ScrollRail
      label="Sort by"
      gap="sm"
      snap="none"
      surface="page"
      className={cn('md:hidden', dataTableSortBarVariants())}
    >
      {/* The header row already sorts; this says the chips are more of the same. */}
      <span aria-hidden className="shrink-0 self-center text-xs text-neutral-11">
        Also sort by
      </span>
      {offHeaderSortable.map((column) => {
        const isActive = sortKey === column.key;
        return (
          <button
            key={column.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => handleSort(column)}
            className={cn(dataTableSortChipVariants({ active: isActive }))}
          >
            {column.header}
            {isActive &&
              (sortDirection === 'asc' ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              ))}
          </button>
        );
      })}
    </ScrollRail>
  );

  const renderMobileSummary = () => (
    <>
      {offHeaderSortable.length > 0 && renderOffHeaderSorts()}
      <div
        className={cn(dataTableSummaryListVariants())}
        style={{ gridTemplateColumns: summaryTracks }}
      >
        {renderSummaryHeader()}
        {sortedData.map(renderSummaryRow)}
      </div>
    </>
  );

  const renderDesktopTable = (forceVisible = false) => (
    <div
      className={cn(dataTableContainerVariants(), forceVisible ? '' : 'hidden md:block', className)}
    >
      <table className={cn(dataTableVariants())}>
        <thead className={cn(dataTableTheadVariants({ sticky: stickyHeader }))}>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                onClick={() => handleSort(column)}
                className={cn(dataTableHeaderCellVariants({ sortable: Boolean(column.sortable) }))}
                style={{ width: column.width, ...headerCellStyle }}
                aria-sort={
                  column.sortable
                    ? sortKey === column.key
                      ? sortDirection === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                    : undefined
                }
              >
                <div className="flex items-center gap-1">
                  {column.header}
                  {getSortIcon(column)}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn(dataTableBodyVariants())}>
          {sortedData.map((row, index) => (
            <tr
              key={index}
              {...openerProps(row)}
              className={cn(dataTableRowVariants({ clickable: Boolean(onRowClick) }))}
              style={rowStyle}
            >
              {columns.map((column) => (
                <td key={column.key} className={cn(dataTableCellVariants())} style={cellStyle}>
                  {renderCellContent(row, column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      {mobileMode === 'cards' && renderMobileCards()}
      {mobileMode === 'summary' && renderMobileSummary()}
      {renderDesktopTable(mobileMode === 'scroll')}
    </>
  );
}
