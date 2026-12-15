/**
 * Tests for DataTable component
 *
 * Tests the sortable table with loading/empty states, column rendering,
 * sort cycling, row click handling, and mobile card view.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DataTable,
  resolveColumnRoles,
  dataTableHeaderCellVariants,
  dataTableBodyVariants,
  dataTableRowVariants,
  dataTableSummaryRowVariants,
  dataTableSummaryHeaderVariants,
  dataTableSortChipVariants,
  dataTableMobileCardVariants,
  type ColumnDef,
} from '../src/components/DataTable';

interface TestRow {
  id: number;
  name: string;
  age: number;
}

const testData: TestRow[] = [
  { id: 1, name: 'Alice', age: 30 },
  { id: 2, name: 'Bob', age: 25 },
  { id: 3, name: 'Charlie', age: 35 },
];

const columns: ColumnDef<TestRow>[] = [
  { key: 'name', header: 'Name', sortable: true, accessor: (row) => row.name },
  { key: 'age', header: 'Age', sortable: true, accessor: (row) => row.age },
  { key: 'id', header: 'ID' },
];

describe('DataTable', () => {
  describe('rendering', () => {
    it('renders table with headers', () => {
      render(<DataTable data={testData} columns={columns} />);

      // Desktop table is hidden via CSS class, but still in DOM
      expect(screen.getAllByText('Name').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Age').length).toBeGreaterThan(0);
      expect(screen.getAllByText('ID').length).toBeGreaterThan(0);
    });

    it('renders data rows', () => {
      render(<DataTable data={testData} columns={columns} />);
      expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Charlie').length).toBeGreaterThan(0);
    });

    it('renders cell values using accessor', () => {
      render(<DataTable data={testData} columns={columns} />);
      expect(screen.getAllByText('30').length).toBeGreaterThan(0);
      expect(screen.getAllByText('25').length).toBeGreaterThan(0);
    });

    it('renders cell values by key when no accessor or render', () => {
      render(<DataTable data={testData} columns={columns} />);
      // ID column has no accessor/render, should use row[key]
      expect(screen.getAllByText('1').length).toBeGreaterThan(0);
      expect(screen.getAllByText('2').length).toBeGreaterThan(0);
    });
  });

  describe('loading state', () => {
    it('shows spinner when loading', () => {
      const { container } = render(<DataTable data={[]} columns={columns} loading />);
      // Spinner renders a Lucide SVG with animate-spin class
      expect(container.querySelector('.animate-spin')).not.toBeNull();
    });

    it('does not render table when loading', () => {
      render(<DataTable data={testData} columns={columns} loading />);
      expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    });
  });

  describe('empty state', () => {
    it('shows default empty message', () => {
      render(<DataTable data={[]} columns={columns} />);
      expect(screen.getByText('No data to display')).toBeInTheDocument();
    });

    it('shows custom empty state', () => {
      render(<DataTable data={[]} columns={columns} emptyState={<div>Custom empty</div>} />);
      expect(screen.getByText('Custom empty')).toBeInTheDocument();
    });
  });

  describe('sorting', () => {
    // Helper to get table row names from the desktop view
    function getDesktopRowNames(container: HTMLElement): string[] {
      const table = container.querySelector('table');
      if (!table) return [];
      const cells = table.querySelectorAll('tbody td');
      return Array.from(cells)
        .filter((_, i) => i % 3 === 0) // First column (name) in each row
        .map((td) => td.textContent || '');
    }

    // Helper to click a column header by name in the desktop table
    function getColumnHeader(container: HTMLElement, headerText: string): HTMLElement | null {
      const headers = container.querySelectorAll('th');
      for (const th of headers) {
        if (th.textContent?.includes(headerText)) return th;
      }
      return null;
    }

    it('sorts ascending on first click of sortable column', async () => {
      const user = userEvent.setup();
      const { container } = render(<DataTable data={testData} columns={columns} />);

      const ageHeader = getColumnHeader(container, 'Age');
      expect(ageHeader).not.toBeNull();
      await user.click(ageHeader!);

      // After ascending sort by age: Bob (25), Alice (30), Charlie (35)
      expect(getDesktopRowNames(container)).toEqual(['Bob', 'Alice', 'Charlie']);
    });

    it('sorts descending on second click', async () => {
      const user = userEvent.setup();
      const { container } = render(<DataTable data={testData} columns={columns} />);

      const ageHeader = getColumnHeader(container, 'Age');
      // Click twice: asc -> desc
      await user.click(ageHeader!);
      await user.click(ageHeader!);

      // After descending sort by age: Charlie (35), Alice (30), Bob (25)
      expect(getDesktopRowNames(container)).toEqual(['Charlie', 'Alice', 'Bob']);
    });

    it('resets sort on third click', async () => {
      const user = userEvent.setup();
      const { container } = render(<DataTable data={testData} columns={columns} />);

      const ageHeader = getColumnHeader(container, 'Age');
      // Click three times: asc -> desc -> reset
      await user.click(ageHeader!);
      await user.click(ageHeader!);
      await user.click(ageHeader!);

      // Back to original order: Alice, Bob, Charlie
      expect(getDesktopRowNames(container)).toEqual(['Alice', 'Bob', 'Charlie']);
    });

    it('does not sort non-sortable columns', async () => {
      const user = userEvent.setup();
      const { container } = render(<DataTable data={testData} columns={columns} />);

      const idHeader = getColumnHeader(container, 'ID');
      await user.click(idHeader!);

      // Order should remain unchanged
      expect(getDesktopRowNames(container)).toEqual(['Alice', 'Bob', 'Charlie']);
    });
  });

  describe('custom render', () => {
    it('uses custom render function for cell content', () => {
      const columnsWithRender: ColumnDef<TestRow>[] = [
        {
          key: 'name',
          header: 'Name',
          render: (row) => <strong data-testid="bold-name">{row.name.toUpperCase()}</strong>,
        },
      ];

      render(<DataTable data={testData} columns={columnsWithRender} />);
      const boldNames = screen.getAllByTestId('bold-name');
      expect(boldNames.length).toBeGreaterThan(0);
      expect(boldNames[0].textContent).toBe('ALICE');
    });
  });

  describe('row click', () => {
    it('calls onRowClick when a row is clicked', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();

      render(<DataTable data={testData} columns={columns} onRowClick={onClick} />);

      // Click on a name in the mobile card view (always in DOM)
      const aliceElements = screen.getAllByText('Alice');
      await user.click(aliceElements[0]);

      expect(onClick).toHaveBeenCalledWith(testData[0]);
    });

    it('puts a clickable row in the tab order, and Enter or Space opens it', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<DataTable data={testData} columns={columns} onRowClick={onClick} mobile="scroll" />);

      const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
      await user.tab();
      expect(rows[0]).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onClick).toHaveBeenLastCalledWith(testData[0]);

      await user.tab();
      expect(rows[1]).toHaveFocus();
      await user.keyboard(' ');
      expect(onClick).toHaveBeenLastCalledWith(testData[1]);
      expect(onClick).toHaveBeenCalledTimes(2);
    });

    it('names a clickable row by rowLabel, on the table and on the summary row', () => {
      render(
        <DataTable
          data={testData}
          columns={columns}
          onRowClick={vi.fn()}
          rowLabel={(row) => `Open ${row.name}`}
        />
      );
      const table = screen.getByRole('table');
      expect(within(table).getByRole('row', { name: 'Open Bob' })).toHaveAttribute('tabindex', '0');
      // The summary list below `md` is the only place a row is a button.
      expect(screen.getByRole('button', { name: 'Open Bob' })).toBeTruthy();
    });

    it('leaves a row out of the tab order when nothing opens it', () => {
      render(<DataTable data={testData} columns={columns} mobile="scroll" />);
      const rows = within(screen.getByRole('table')).getAllByRole('row');
      for (const row of rows) expect(row).not.toHaveAttribute('tabindex');
    });

    it('leaves a click or Enter on a control inside a cell to that control', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      const onButton = vi.fn();
      const withButton: ColumnDef<TestRow>[] = [
        ...columns,
        {
          key: 'act',
          header: 'Act',
          render: (row) => (
            <button type="button" onClick={onButton}>
              Act on {row.name}
            </button>
          ),
        },
      ];
      render(
        <DataTable data={[testData[0]]} columns={withButton} onRowClick={onClick} mobile="scroll" />
      );
      const button = screen.getByRole('button', { name: 'Act on Alice' });
      button.focus();
      await user.keyboard('{Enter}');
      await user.click(button);
      expect(onButton).toHaveBeenCalledTimes(2);
      expect(onClick).not.toHaveBeenCalled();
    });

    it('makes a clickable card a named button the keyboard reaches', async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(
        <DataTable
          data={[testData[0]]}
          columns={columns}
          onRowClick={onClick}
          rowLabel={(row) => `Open ${row.name}`}
          mobile="cards"
        />
      );
      const card = screen.getByRole('button', { name: 'Open Alice' });
      await user.tab();
      expect(card).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onClick).toHaveBeenCalledWith(testData[0]);
    });
  });

  describe('mobile card view', () => {
    it('renders mobile cards', () => {
      const { container } = render(<DataTable data={testData} columns={columns} />);

      // Mobile cards are in a div with md:hidden class
      const mobileContainer = container.querySelector('.md\\:hidden');
      expect(mobileContainer).not.toBeNull();
    });

    // `mobile="cards"` is explicit: these suites are about the card presentation.
    it('uses custom mobileCardRender when provided', () => {
      render(
        <DataTable
          data={testData}
          columns={columns}
          mobile="cards"
          mobileCardRender={(row) => (
            <div data-testid="custom-card">
              {row.name} - {row.age}
            </div>
          )}
        />
      );

      const customCards = screen.getAllByTestId('custom-card');
      expect(customCards.length).toBe(3);
      expect(customCards[0].textContent).toBe('Alice - 30');
    });

    it('hides columns marked with mobileHide', () => {
      const columnsWithHide: ColumnDef<TestRow>[] = [
        { key: 'name', header: 'Name' },
        { key: 'age', header: 'Age', mobileHide: true },
      ];

      const { container } = render(
        <DataTable data={[testData[0]]} columns={columnsWithHide} mobile="cards" />
      );

      const mobileContainer = container.querySelector('.md\\:hidden');
      if (mobileContainer) {
        // Mobile view should not show the Age header
        expect(within(mobileContainer as HTMLElement).queryByText('Age')).not.toBeInTheDocument();
        // But should show the Name header
        expect(within(mobileContainer as HTMLElement).getByText('Name')).toBeInTheDocument();
      }
    });
  });

  describe('accessibility', () => {
    function getColumnHeader(container: HTMLElement, headerText: string): HTMLElement | null {
      const headers = container.querySelectorAll('th');
      for (const th of headers) {
        if (th.textContent?.includes(headerText)) return th;
      }
      return null;
    }

    it('sortable columns have aria-sort="none" by default', () => {
      const { container } = render(<DataTable data={testData} columns={columns} />);
      const nameHeader = getColumnHeader(container, 'Name');
      expect(nameHeader).toHaveAttribute('aria-sort', 'none');
    });

    it('non-sortable columns do not have aria-sort', () => {
      const { container } = render(<DataTable data={testData} columns={columns} />);
      const idHeader = getColumnHeader(container, 'ID');
      expect(idHeader).not.toHaveAttribute('aria-sort');
    });

    it('shows ascending when sorted asc', async () => {
      const user = userEvent.setup();
      const { container } = render(<DataTable data={testData} columns={columns} />);
      const nameHeader = getColumnHeader(container, 'Name')!;
      await user.click(nameHeader);
      expect(nameHeader).toHaveAttribute('aria-sort', 'ascending');
    });

    it('shows descending when sorted desc', async () => {
      const user = userEvent.setup();
      const { container } = render(<DataTable data={testData} columns={columns} />);
      const nameHeader = getColumnHeader(container, 'Name')!;
      await user.click(nameHeader); // asc
      await user.click(nameHeader); // desc
      expect(nameHeader).toHaveAttribute('aria-sort', 'descending');
    });
  });

  describe('compactMobile', () => {
    it('hides mobile card view when compactMobile is true', () => {
      const { container } = render(<DataTable data={testData} columns={columns} compactMobile />);
      expect(container.querySelector('.md\\:hidden')).toBeNull();
    });

    it('renders table without hidden class when compactMobile is true', () => {
      const { container } = render(<DataTable data={testData} columns={columns} compactMobile />);
      const tableContainer = container.querySelector('.overflow-x-auto');
      expect(tableContainer).not.toBeNull();
      expect(tableContainer?.classList.contains('hidden')).toBe(false);
    });

    it('still renders a mobile view by default, and it is the summary list', () => {
      const { container } = render(<DataTable data={testData} columns={columns} />);
      expect(container.querySelector('.md\\:hidden')).not.toBeNull();
      expect(container.querySelector('.md\\:hidden.divide-y')).not.toBeNull();
    });
  });

  describe('className', () => {
    it('applies className to loading state', () => {
      const { container } = render(
        <DataTable data={[]} columns={columns} loading className="custom" />
      );
      expect(container.querySelector('.custom')).not.toBeNull();
    });

    it('applies className to empty state', () => {
      const { container } = render(<DataTable data={[]} columns={columns} className="custom" />);
      expect(container.querySelector('.custom')).not.toBeNull();
    });
  });

  describe('resolveColumnRoles', () => {
    it('promotes the first column to primary when nothing declares one', () => {
      expect(
        resolveColumnRoles([
          { key: 'a', header: 'A' },
          { key: 'b', header: 'B' },
        ])
      ).toEqual(['primary', 'secondary']);
    });

    it('does not infer a primary when one is declared', () => {
      expect(
        resolveColumnRoles([
          { key: 'a', header: 'A' },
          { key: 'b', header: 'B', role: 'primary' },
        ])
      ).toEqual(['secondary', 'primary']);
    });

    it('skips detail columns when inferring the primary', () => {
      expect(
        resolveColumnRoles([
          { key: 'a', header: 'A', role: 'detail' },
          { key: 'b', header: 'B' },
        ])
      ).toEqual(['detail', 'primary']);
    });

    it('maps the deprecated mobileHide alias to detail', () => {
      expect(
        resolveColumnRoles([
          { key: 'a', header: 'A' },
          { key: 'b', header: 'B', mobileHide: true },
        ])
      ).toEqual(['primary', 'detail']);
    });

    it('lets an explicit role beat the deprecated alias', () => {
      expect(
        resolveColumnRoles([{ key: 'a', header: 'A', mobileHide: true, role: 'secondary' }])
      ).toEqual(['secondary']);
    });

    it('treats mobileHide: false as unset', () => {
      expect(resolveColumnRoles([{ key: 'a', header: 'A', mobileHide: false }])).toEqual([
        'primary',
      ]);
    });
  });

  describe('mobile mode selection', () => {
    // The default is the compact, complete presentation: a phone gets one row per record.
    it('defaults to summary — one row per record, for every call site', () => {
      const { container } = render(<DataTable data={testData} columns={columns} />);
      expect(container.querySelector('.md\\:hidden.divide-y')).not.toBeNull();
      expect(container.querySelector('.md\\:hidden.space-y-3')).toBeNull();
    });

    // The vertical cost and the nothing-dropped rule, asserted together on the default.
    it('gives a phone one tappable row per record with nothing dropped, by default', async () => {
      const user = userEvent.setup();
      const detailColumns: ColumnDef<TestRow>[] = [
        { key: 'name', header: 'Name', role: 'primary' },
        { key: 'age', header: 'Age', role: 'secondary' },
        { key: 'id', header: 'ID', role: 'detail' },
      ];
      const { container } = render(<DataTable data={testData} columns={detailColumns} />);
      const list = container.querySelector('.md\\:hidden.divide-y') as HTMLElement;
      expect(list).not.toBeNull();

      // (a) one row per record — not a per-column label stack.
      const rows = within(list).getAllByRole('button', { expanded: false });
      expect(rows).toHaveLength(testData.length);

      // (c) the 44px touch floor survives the compact presentation.
      expect(rows[0].className).toContain('min-h-11');

      // (b) the detail column is unreachable in the collapsed row and reachable
      // after the disclosure — the datum is reorganised, never discarded.
      expect(within(list).queryByText('ID')).not.toBeInTheDocument();
      await user.click(rows[0]);
      expect(within(list).getByText('ID')).toBeInTheDocument();
    });

    it('mobile="scroll" drops the mobile view and shows the table at every width', () => {
      const { container } = render(<DataTable data={testData} columns={columns} mobile="scroll" />);
      expect(container.querySelector('.md\\:hidden')).toBeNull();
      expect(container.querySelector('.hidden.md\\:block')).toBeNull();
    });

    it('mobile wins over the deprecated compactMobile', () => {
      const { container } = render(
        <DataTable data={testData} columns={columns} mobile="cards" compactMobile />
      );
      expect(container.querySelector('.md\\:hidden.space-y-3')).not.toBeNull();
    });
  });

  describe('mobile="summary"', () => {
    // 'name' is primary by inference, 'age' secondary, 'id' detail.
    const roleColumns: ColumnDef<TestRow>[] = [
      { key: 'name', header: 'Name', sortable: true, accessor: (row) => row.name },
      { key: 'age', header: 'Age', sortable: true, accessor: (row) => row.age, role: 'secondary' },
      { key: 'id', header: 'ID', role: 'detail' },
    ];

    const summaryList = (container: HTMLElement) =>
      container.querySelector('.divide-y') as HTMLElement;
    // The records, without the header row's sort buttons.
    const records = (container: HTMLElement) =>
      [...summaryList(container).children].slice(1) as HTMLElement[];

    it('renders one row per record', () => {
      const { container } = render(
        <DataTable data={testData} columns={roleColumns} mobile="summary" />
      );
      expect(records(container)).toHaveLength(3);
      for (const record of records(container)) {
        expect(within(record).getByRole('button', { expanded: false })).toBeInTheDocument();
      }
    });

    it('shows the primary and secondary values in the collapsed row', () => {
      const { container } = render(
        <DataTable data={[testData[0]]} columns={roleColumns} mobile="summary" />
      );
      const list = summaryList(container);
      expect(within(list).getByText('Alice')).toBeInTheDocument();
      expect(within(list).getByText('30')).toBeInTheDocument();
    });

    it('keeps detail values behind the disclosure', () => {
      const { container } = render(
        <DataTable data={[testData[0]]} columns={roleColumns} mobile="summary" />
      );
      expect(within(summaryList(container)).queryByText('ID')).not.toBeInTheDocument();
    });

    // A phone reorganises a table, it never truncates it.
    it('reveals EVERY remaining column on expand — no column is dropped by width', async () => {
      const user = userEvent.setup();
      const { container } = render(
        <DataTable data={[testData[0]]} columns={roleColumns} mobile="summary" />
      );
      const list = summaryList(container);
      await user.click(within(records(container)[0]).getByRole('button'));

      for (const column of roleColumns) {
        const shown =
          within(list).queryAllByText(column.header).length > 0 ||
          within(list).queryAllByText(String(testData[0][column.key as keyof TestRow])).length > 0;
        expect(shown).toBe(true);
      }
    });

    it('caps the summary row at two secondary columns, deferring the rest', async () => {
      const user = userEvent.setup();
      const manyColumns: ColumnDef<TestRow>[] = [
        { key: 'name', header: 'Name', role: 'primary' },
        { key: 'age', header: 'Age', role: 'secondary' },
        { key: 'id', header: 'ID', role: 'secondary' },
        { key: 'extra', header: 'Extra', role: 'secondary', render: () => 'EXTRA-VALUE' },
      ];
      const { container } = render(
        <DataTable data={[testData[0]]} columns={manyColumns} mobile="summary" />
      );
      const list = summaryList(container);
      expect(within(list).queryByText('EXTRA-VALUE')).not.toBeInTheDocument();

      await user.click(within(records(container)[0]).getByRole('button'));
      expect(within(list).getByText('EXTRA-VALUE')).toBeInTheDocument();
    });

    it('wires aria-expanded and aria-controls to the detail panel', async () => {
      const user = userEvent.setup();
      const { container } = render(
        <DataTable data={[testData[0]]} columns={roleColumns} mobile="summary" />
      );
      const row = within(records(container)[0]).getByRole('button');
      expect(row).toHaveAttribute('aria-expanded', 'false');

      await user.click(row);
      expect(row).toHaveAttribute('aria-expanded', 'true');
      const detailId = row.getAttribute('aria-controls');
      expect(container.querySelector(`#${CSS.escape(detailId as string)}`)).not.toBeNull();
    });

    it('collapses again on a second click', async () => {
      const user = userEvent.setup();
      const { container } = render(
        <DataTable data={[testData[0]]} columns={roleColumns} mobile="summary" />
      );
      const row = within(records(container)[0]).getByRole('button');
      await user.click(row);
      await user.click(row);
      expect(row).toHaveAttribute('aria-expanded', 'false');
    });

    it('gives the disclosure its own target when the row already opens a record', async () => {
      const user = userEvent.setup();
      const onRowClick = vi.fn();
      const { container } = render(
        <DataTable
          data={[testData[0]]}
          columns={roleColumns}
          mobile="summary"
          onRowClick={onRowClick}
        />
      );
      const list = summaryList(container);
      const disclosure = within(list).getByRole('button', { name: 'Show details' });

      // Expanding must not also open the record.
      await user.click(disclosure);
      expect(onRowClick).not.toHaveBeenCalled();
      expect(within(list).getByRole('button', { name: 'Hide details' })).toBeInTheDocument();

      await user.click(within(list).getByText('Alice'));
      expect(onRowClick).toHaveBeenCalledWith(testData[0]);
    });

    it("lays every record on the header row's tracks, so a column lines up", () => {
      // happy-dom draws no layout, so the classes are the contract: one grid
      // owns the tracks and every row is a subgrid of it. A row laid out on
      // its own sizes each cell to its own content, and no two rows align.
      const { container } = render(
        <DataTable data={testData} columns={roleColumns} mobile="summary" />
      );
      const list = summaryList(container);
      expect(list).toHaveClass('grid');
      expect(list.style.gridTemplateColumns).toBe('minmax(0, 1fr) fit-content(30%) 1rem');
      const [header, ...rows] = [...list.children];
      expect(header).toHaveClass('col-span-full', 'grid-cols-subgrid');
      for (const row of rows) {
        expect(row).toHaveClass('col-span-full', 'grid-cols-subgrid');
        expect(within(row as HTMLElement).getByRole('button')).toHaveClass('grid-cols-subgrid');
      }
    });

    it('wraps a long value inside its column instead of truncating it', () => {
      const { container } = render(
        <DataTable data={[testData[0]]} columns={roleColumns} mobile="summary" />
      );
      const cell = within(summaryList(container)).getByText('Alice');
      expect(cell).toHaveClass('wrap-anywhere', 'min-w-0');
      expect(cell).not.toHaveClass('truncate');
    });

    it('labels each shown column once, above its values', () => {
      const { container } = render(
        <DataTable data={testData} columns={roleColumns} mobile="summary" />
      );
      const header = summaryList(container).children[0] as HTMLElement;
      expect(header).toHaveTextContent(/^NameAge$/);
      // 'id' is behind the disclosure, so it is not a column here.
      expect(within(header).queryByText('ID')).not.toBeInTheDocument();
    });

    it("gives a clickable row's disclosure the last track to itself", () => {
      const { container } = render(
        <DataTable
          data={[testData[0]]}
          columns={roleColumns}
          mobile="summary"
          onRowClick={vi.fn()}
        />
      );
      const list = summaryList(container);
      expect(list.style.gridTemplateColumns).toBe('minmax(0, 1fr) fit-content(30%) 2.75rem');
      const record = within(list).getByText('Alice').closest('button');
      expect(record).toHaveClass('col-[1/-2]');
      expect(record).not.toHaveClass('w-full');
    });

    describe('sorting survives on mobile', () => {
      const header = (container: HTMLElement) => summaryList(container).children[0] as HTMLElement;

      it("makes each sortable column's label its sort control", () => {
        const columns: ColumnDef<TestRow>[] = [
          { key: 'name', header: 'Name', sortable: true, accessor: (row) => row.name },
          { key: 'id', header: 'ID', role: 'secondary' },
        ];
        const { container } = render(
          <DataTable data={testData} columns={columns} mobile="summary" />
        );
        expect(within(header(container)).getByRole('button', { name: 'Name' })).toBeInTheDocument();
        // 'id' is not sortable, so its label is only a label.
        expect(within(header(container)).getByText('ID').closest('button')).toBeNull();
      });

      it('cycles asc -> desc -> off, tracking aria-pressed', async () => {
        const user = userEvent.setup();
        const { container } = render(
          <DataTable data={testData} columns={roleColumns} mobile="summary" />
        );
        const name = () => within(header(container)).getByRole('button', { name: /^Name/ });

        expect(name()).toHaveAttribute('aria-pressed', 'false');
        await user.click(name());
        expect(name()).toHaveAttribute('aria-pressed', 'true');
        await user.click(name());
        expect(name()).toHaveAttribute('aria-pressed', 'true');
        await user.click(name());
        expect(name()).toHaveAttribute('aria-pressed', 'false');
      });

      it('actually reorders the rows', async () => {
        const user = userEvent.setup();
        const { container } = render(
          <DataTable data={testData} columns={roleColumns} mobile="summary" />
        );
        await user.click(within(header(container)).getByRole('button', { name: /^Age/ }));
        expect(records(container)[0]).toHaveTextContent('Bob'); // youngest, ascending
      });

      it('keeps a sortable column that has no header label sortable, from a chip', async () => {
        const user = userEvent.setup();
        const columns: ColumnDef<TestRow>[] = [
          { key: 'name', header: 'Name', sortable: true, accessor: (row) => row.name },
          {
            key: 'age',
            header: 'Age',
            sortable: true,
            accessor: (row) => row.age,
            role: 'detail',
          },
        ];
        const { container } = render(
          <DataTable data={testData} columns={columns} mobile="summary" />
        );
        const bar = within(container).getByRole('group', { name: 'Sort by' });
        // Only the column the header row does not already sort.
        expect(
          within(bar)
            .getAllByRole('button')
            .map((b) => b.textContent)
        ).toEqual(['Age']);
        await user.click(within(bar).getByRole('button', { name: /^Age/ }));
        expect(records(container)[0]).toHaveTextContent('Bob'); // youngest, ascending
      });

      it('draws no chip bar when the header row sorts every sortable column', () => {
        const { container } = render(
          <DataTable data={testData} columns={roleColumns} mobile="summary" />
        );
        expect(within(container).queryByRole('group', { name: 'Sort by' })).not.toBeInTheDocument();
      });

      it('draws no sort control when nothing is sortable', () => {
        const { container } = render(
          <DataTable data={testData} columns={[{ key: 'name', header: 'Name' }]} mobile="summary" />
        );
        expect(within(header(container)).queryByRole('button')).not.toBeInTheDocument();
      });
    });
  });
});

// The class strings are the thing under review when the design-language sweep
// swaps a literal neutral step for its role token, and DataTable carries more
// of those sites than any other component while having no component snapshot
// at all. Snapshotting the CVA output directly — a pure string, no render, no
// DOM, no Base UI id counter — makes the swap's diff the reviewable artifact.
describe('DataTable design-language class strings', () => {
  it('marks a sortable header cell as interactive', () => {
    const classes = dataTableHeaderCellVariants({ sortable: true });
    expect(classes).toContain('cursor-pointer select-none');
    expect(classes).toContain('uppercase');
  });

  it('divides body rows and paints them the page surface', () => {
    const classes = dataTableBodyVariants();
    expect(classes).toContain('divide-y');
    expect(classes).toContain('bg-surface-page');
  });

  it('marks a clickable row with its hover fill and focus ring', () => {
    const classes = dataTableRowVariants({ clickable: true });
    expect(classes).toContain('cursor-pointer hover:bg-surface-chrome');
    expect(classes).toContain('focus-visible:ring-primary-8');
  });

  it('gives a summary row the hover fill and touch floor', () => {
    const classes = dataTableSummaryRowVariants();
    expect(classes).toContain('hover:bg-surface-chrome');
    expect(classes).toContain('min-h-11');
  });

  for (const active of [true, false] as const) {
    it(`paints the sort chip's active state: active=${active}`, () => {
      const classes = dataTableSortChipVariants({ active });
      expect(classes).toContain(
        active ? 'bg-surface-control' : 'border-border-interactive bg-transparent'
      );
      expect(classes).toContain('rounded-control');
    });
  }

  it('gives the mobile summary header its small caps label styling', () => {
    const classes = dataTableSummaryHeaderVariants();
    expect(classes).toContain('grid-cols-subgrid');
    expect(classes).toContain('text-xs font-semibold uppercase');
  });

  it('marks a clickable mobile card with its own hover and ring tokens', () => {
    const classes = dataTableMobileCardVariants({ clickable: true });
    expect(classes).toContain('hover:border-border-interactive');
    expect(classes).toContain('focus-visible:ring-primary-8');
  });
});
