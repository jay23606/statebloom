/** @vitest-environment jsdom */
// a11y + behavior coverage for the headless Table primitive. Unlike
// Select/RadioGroup/ToggleGroup/Accordion (native compound parts, ADR-0010), Table is a
// data/config-driven primitive that composes `createVirtualList` (ADR-0010 §5: simple/config
// primitives stay config-object). What it adds over virtual-list is narrow: sortable column headers
// (`aria-sort` + an operable affordance + an `onSort` hook), an accessible name (caption), and
// pass-through of virtual-list's selection/activate hooks.
//
// These tests assert exactly that seam:
//  1. the grid has an accessible name from the caption;
//  2. sortable columnheaders expose `aria-sort` and cycle it (none→ascending→descending→none) on
//     click and Enter/Space, firing `onSort(columnKey, direction)`;
//  3. non-sortable columnheaders have no `aria-sort` and no affordance;
//  4. single-sort: sorting a second column resets the first back to `none`;
//  5. the composed virtual-list renders the body rows (role=row/gridcell) — proving composition,
//     not duplication — and header/body share the same column count;
//  6. selection is delegated, not reimplemented: virtual-list's `aria-multiselectable`/
//     `aria-selected` seam and `onSelectionChange` still work through the Table.
// jsdom has no layout engine, so every assertion is on DOM/ARIA structure, never pixels.
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectionDelta } from '@statebloom/boundaries';
import { createTable, type TableColumn, type TableHandle } from './table.js';

interface Row {
  id: string;
  status: string;
  title: string;
}

const columns: TableColumn<Row>[] = [
  { cell: (r) => r.id, header: 'ID', key: 'id', sortable: true },
  { cell: (r) => r.title, header: 'Title', key: 'title', sortable: true },
  { cell: (r) => r.status, header: 'Status', key: 'status' }, // not sortable
];

const ROW_H = 20;
let container: HTMLElement;
// Undisposed instances leave virtual-list's per-row effects + listeners live for the rest of the
// file; disposing in afterEach keeps each test's Table fully torn down (mirrors virtual-list.a11y).
let current: TableHandle<Row> | undefined;

function mount(opts: Partial<Parameters<typeof createTable<Row>>[0]> = {}): TableHandle<Row> {
  container = document.createElement('div');
  document.body.append(container);
  current = createTable<Row>({
    caption: 'Tasks',
    columns,
    container,
    overscan: 2,
    rowHeight: ROW_H,
    viewportHeight: 100,
    ...opts,
  });
  return current;
}

function mkRows(start: number, n: number): Row[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `t${start + i}`,
    status: 'todo',
    title: `Task ${start + i}`,
  }));
}

const reset = (start: number, rows: Row[], count: number): ProjectionDelta<Row> => ({
  result: { count, rows, start },
  type: 'reset',
});

/** The header row virtual-list renders is `role="row"` + `aria-rowindex="1"`. */
const headerRow = (): HTMLElement =>
  container.querySelector<HTMLElement>('[role="row"][aria-rowindex="1"]')!;

const headerCell = (colIndex: number): HTMLElement =>
  headerRow().querySelector<HTMLElement>(`[role="columnheader"][aria-colindex="${colIndex}"]`)!;

const affordance = (colIndex: number): HTMLElement | null =>
  headerCell(colIndex).querySelector<HTMLElement>('[role="button"]');

const activateByKey = (target: HTMLElement, k: string): void =>
  void target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: k }));

afterEach(() => {
  current?.destroy();
  current = undefined;
  container?.remove();
  for (const el of document.querySelectorAll('[aria-live="polite"]')) el.remove();
});

describe('Table — accessible name (caption)', () => {
  it('gives the role="grid" container an accessible name from the caption', () => {
    mount({ caption: 'Team backlog' });
    expect(container.getAttribute('role')).toBe('grid');
    expect(container.getAttribute('aria-label')).toBe('Team backlog');
  });
});

describe('Table — sortable columnheaders (net-new over virtual-list)', () => {
  it('sortable headers start at aria-sort="none" and carry an operable affordance', () => {
    mount();
    expect(headerCell(1).getAttribute('aria-sort')).toBe('none');
    expect(headerCell(2).getAttribute('aria-sort')).toBe('none');
    // The affordance is a focusable role="button" a keyboard user can reach + activate.
    expect(affordance(1)?.getAttribute('role')).toBe('button');
    expect(affordance(1)?.tabIndex).toBe(0);
  });

  it('non-sortable headers have no aria-sort and no affordance', () => {
    mount();
    expect(headerCell(3).hasAttribute('aria-sort')).toBe(false);
    expect(affordance(3)).toBeNull();
  });

  it('a click cycles none→ascending→descending→none and fires onSort each step', () => {
    const calls: Array<[string, string]> = [];
    mount({ onSort: (columnKey, direction) => calls.push([columnKey, direction]) });
    const button = affordance(1)!;

    button.click();
    expect(headerCell(1).getAttribute('aria-sort')).toBe('ascending');
    button.click();
    expect(headerCell(1).getAttribute('aria-sort')).toBe('descending');
    button.click();
    expect(headerCell(1).getAttribute('aria-sort')).toBe('none');

    expect(calls).toEqual([
      ['id', 'ascending'],
      ['id', 'descending'],
      ['id', 'none'],
    ]);
  });

  it('Enter and Space on the affordance advance the sort just like a click', () => {
    const calls: Array<[string, string]> = [];
    mount({ onSort: (columnKey, direction) => calls.push([columnKey, direction]) });
    const button = affordance(2)!;

    activateByKey(button, 'Enter');
    expect(headerCell(2).getAttribute('aria-sort')).toBe('ascending');
    activateByKey(button, ' ');
    expect(headerCell(2).getAttribute('aria-sort')).toBe('descending');

    expect(calls).toEqual([
      ['title', 'ascending'],
      ['title', 'descending'],
    ]);
  });

  it('Enter and Space on a sortable header neither activate nor select the cursor row', () => {
    const sorts: string[] = [];
    const activations: unknown[] = [];
    const selections: unknown[] = [];
    const list = mount({
      onActivate: (rank) => activations.push(rank),
      onSelectionChange: (ranks) => selections.push(ranks),
      onSort: (columnKey, direction) => sorts.push(`${columnKey}:${direction}`),
    });
    list.apply(reset(0, mkRows(0, 5), 5));
    const button = affordance(1)!;
    const rankBefore = list.list.selectedRank;
    const selectedBefore = container.querySelectorAll('[aria-selected="true"]').length;

    activateByKey(button, 'Enter');
    activateByKey(button, ' ');
    expect(sorts).toEqual(['id:ascending', 'id:descending']);
    //
    expect(activations).toEqual([]);
    //
    expect(selections).toEqual([]);
    expect(container.querySelectorAll('[aria-selected="true"]').length).toBe(selectedBefore);
    //
    for (const k of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      activateByKey(button, k);
      expect(list.list.selectedRank).toBe(rankBefore);
    }
  });

  it('is single-sort: sorting a second column resets the first back to none', () => {
    const calls: Array<[string, string]> = [];
    mount({ onSort: (columnKey, direction) => calls.push([columnKey, direction]) });

    affordance(1)!.click(); // id → ascending
    affordance(2)!.click(); // title → ascending, id resets
    expect(headerCell(1).getAttribute('aria-sort')).toBe('none');
    expect(headerCell(2).getAttribute('aria-sort')).toBe('ascending');
    expect(calls).toEqual([
      ['id', 'ascending'],
      ['title', 'ascending'],
    ]);
  });

  it('honors a controlled initial sort, and setSort updates aria-sort WITHOUT firing onSort', () => {
    const calls: Array<[string, string]> = [];
    const table = mount({
      onSort: (columnKey, direction) => calls.push([columnKey, direction]),
      sort: { columnKey: 'title', direction: 'descending' },
    });
    expect(headerCell(2).getAttribute('aria-sort')).toBe('descending');

    table.setSort({ columnKey: 'id', direction: 'ascending' });
    expect(headerCell(1).getAttribute('aria-sort')).toBe('ascending');
    expect(headerCell(2).getAttribute('aria-sort')).toBe('none');
    expect(calls).toEqual([]); // programmatic control is silent — no onSort echo
    expect(table.sort).toEqual({ columnKey: 'id', direction: 'ascending' });
  });
});

describe('Table — composes virtual-list for the body (not a re-implementation)', () => {
  it('renders the body rows through the composed virtual-list (role=row/gridcell exist)', () => {
    const table = mount();
    table.apply(reset(0, mkRows(0, 3), 3));

    const dataRow = container.querySelector<HTMLElement>('[data-rowindex="0"]');
    expect(dataRow).toBeTruthy();
    const cells = [...dataRow!.querySelectorAll('[role="gridcell"]')];
    expect(cells).toHaveLength(columns.length);
    expect(cells.map((c) => c.getAttribute('aria-colindex'))).toEqual(['1', '2', '3']);
  });

  it('header and body share the same column count', () => {
    const table = mount();
    table.apply(reset(0, mkRows(0, 2), 2));
    const headerCells = headerRow().querySelectorAll('[role="columnheader"]');
    const bodyCells = container
      .querySelector<HTMLElement>('[data-rowindex="0"]')!
      .querySelectorAll('[role="gridcell"]');
    expect(headerCells.length).toBe(columns.length);
    expect(bodyCells.length).toBe(headerCells.length);
  });

  it('sets --vlist-cols on the container so header + body columns align', () => {
    mount({ gridTemplateColumns: '2fr 1fr 1fr' });
    expect(container.style.getPropertyValue('--vlist-cols')).toBe('2fr 1fr 1fr');
  });

  it('lays out header and body rows as grids on --vlist-cols with no stylesheet loaded', () => {
    mount({ gridTemplateColumns: '2fr 1fr 1fr' }).apply(reset(0, mkRows(0, 2), 2));
    expect(document.querySelectorAll('style, link[rel="stylesheet"]')).toHaveLength(0);
    const header = container.querySelector<HTMLElement>('[role="row"][aria-rowindex="1"]')!;
    const body = container.querySelector<HTMLElement>('[data-rowindex="0"]')!;
    for (const row of [header, body]) {
      const style = getComputedStyle(row);
      expect(style.display).toBe('grid');
      // jsdom does not resolve var(); the container carries the value (test above).
      expect(style.gridTemplateColumns).toBe('var(--vlist-cols, none)');
      expect(style.overflow).toBe('hidden'); // a cell's long text never spills onto the next row
      for (const cell of row.querySelectorAll<HTMLElement>('.cell')) {
        expect(getComputedStyle(cell).maxHeight).toBe('100%');
        expect(getComputedStyle(cell).minWidth).toBe('0px');
        expect(getComputedStyle(cell).overflow).toBe('hidden');
      }
    }
  });
});

describe('Table — selection/keyboard are DELEGATED to virtual-list, not reinvented', () => {
  it('keeps virtual-list’s aria-multiselectable seam', () => {
    mount();
    expect(container.getAttribute('aria-multiselectable')).toBe('true');
  });

  it('surfaces virtual-list selection through Table: onSelectionChange fires + aria-selected set', () => {
    const selections: number[][] = [];
    const table = mount({ onSelectionChange: (ranks) => selections.push(ranks) });
    table.apply(reset(0, mkRows(0, 3), 3));

    // Drive selection through the delegated virtual-list handle (pass-through, not reinvented).
    table.list.toggleSelection(1);
    expect(selections).toContainEqual([1]);
    const row = container.querySelector<HTMLElement>('[data-rowindex="1"]');
    expect(row?.getAttribute('aria-selected')).toBe('true');
  });
});
