// @vitest-environment happy-dom
// Render-apply complexity guard for the owned renderer (ADR-001 "render apply"). The
// recycled pool + one-effect-per-row + signal dedupe (`Object.is` in ./signals) mean a coalesced
// patch frame re-renders only the rows whose data actually changed — O(changed rows), not O(window)
// or O(count). A regression to a full-window or full-count re-render storm (e.g. losing the dedupe,
// or rebuilding the pool every frame) is the perf failure mode this guards.
//
// It asserts render *work* (cell-render invocations) rather than wall-clock ms on purpose: the count
// is deterministic and environment-independent, so happy-dom's DOM-op cost and a busy CI runner
// cannot flake it, while a genuine O(count) regression still fails the unit gate that introduces it.
// The real-time per-frame budget is measured against a real browser in the Playwright `store-check`
// gate, where wall-clock timing is meaningful; it does not belong in this DB-free unit gate.
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectionDelta, RowPatch } from '@statebloom/boundaries';
import { applyTableQuery } from './table-query.js';
import { type TableColumn, createTable } from './table.js';
import { type Column, type VirtualList, createVirtualList } from './virtual-list.js';

const ROW_H = 20;
const COUNT = 25_000;
const WINDOW = 64;
const CHANGES_PER_FRAME = 16;

interface Row {
  id: string;
  title: string;
}

let container: HTMLElement;
// Undisposed instances leave their per-row effects and container listeners live for the rest of
// the file; disposing in afterEach keeps each test's VirtualList fully torn down.
let currentList: VirtualList<Row> | undefined;
let destroyTable: (() => void) | undefined;
afterEach(() => {
  currentList?.destroy();
  currentList = undefined;
  destroyTable?.();
  destroyTable = undefined;
  container?.remove();
});

describe('VirtualList — render-apply is O(changed rows)', () => {
  it('re-renders only the changed rows on a coalesced patch frame, not the whole window or count', () => {
    // Count cell renders: a row's per-row effect calls every column `cell` when (and only when)
    // its data signal changes, so this tracks exactly how many rows actually re-rendered.
    let cellRenders = 0;
    const columns: Column<Row>[] = [
      {
        key: 'id',
        cell: (r) => {
          cellRenders++;
          return r.id;
        },
      },
      {
        key: 'title',
        cell: (r) => {
          cellRenders++;
          return r.title;
        },
      },
    ];
    const mkRows = (start: number, n: number): Row[] =>
      Array.from({ length: n }, (_, i) => ({ id: `t${start + i}`, title: `Task ${start + i}` }));

    container = document.createElement('div');
    document.body.append(container);
    const list = createVirtualList<Row>({
      container,
      rowHeight: ROW_H,
      columns,
      viewportHeight: WINDOW * ROW_H,
      overscan: 2,
    });
    currentList = list;
    list.apply({ type: 'reset', result: { rows: mkRows(0, WINDOW), start: 0, count: COUNT } });

    // One coalesced frame: 16 fine-grained edits scattered across distinct visible rows. Each edit
    // is a fresh row object at the same position, so only those rows' data signals change.
    cellRenders = 0;
    const changes: RowPatch<Row>[] = Array.from({ length: CHANGES_PER_FRAME }, (_, i) => {
      const pos = (i * 3) % WINDOW; // 16 distinct positions within the window
      return { pos, row: { id: `t${pos}`, title: `Edit ${i}` } };
    });
    const delta: ProjectionDelta<Row> = { type: 'patch', count: COUNT, changes };
    list.apply(delta);

    // Exactly the changed rows re-render, each across all columns — independent of WINDOW (64) and
    // COUNT (25k). An O(window) or O(count) regression makes this strictly larger and fails here.
    expect(cellRenders).toBe(CHANGES_PER_FRAME * columns.length);
  });
});

describe('VirtualList — render work per interaction', () => {
  // A 600px viewport with the default overscan 8: 29 visible rows + 8 on each side = 45-row window.
  const VIEWPORT = 600;
  const all: Row[] = Array.from({ length: COUNT }, (_, i) => ({ id: `t${i}`, title: `Task ${i}` }));

  function mount(): { rendered: string[]; windows: Array<[number, number]> } {
    const rendered: string[] = [];
    const windows: Array<[number, number]> = [];
    const columns: Column<Row>[] = [
      {
        key: 'title',
        cell: (r) => {
          rendered.push(r.id);
          return r.title;
        },
      },
    ];
    container = document.createElement('div');
    document.body.append(container);
    const list: VirtualList<Row> = createVirtualList<Row>({
      container,
      rowHeight: ROW_H,
      columns,
      viewportHeight: VIEWPORT,
      rowId: (r) => r.id,
      // An in-memory source: every window request is answered with the same row objects.
      onWindowChange: (start, end) => {
        windows.push([start, end]);
        list.apply({ type: 'reset', result: { rows: all.slice(start, end), start, count: COUNT } });
      },
    });
    currentList = list;
    list.apply({ type: 'reset', result: { rows: all.slice(0, 45), start: 0, count: COUNT } });
    rendered.length = 0;
    windows.length = 0;
    return { rendered, windows };
  }

  it('ArrowDown re-renders only the two rows whose cursor state changed', () => {
    const { rendered } = mount();
    container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(rendered.sort()).toEqual(['t0', 't1']); //
  });

  it('scrolling re-renders only the rows that entered the window', () => {
    const { rendered, windows } = mount();
    container.scrollTop = 10 * ROW_H; // start = floor(200 / 20) - 8 = 2 → window [2, 48)
    container.dispatchEvent(new Event('scroll'));
    expect(windows).toEqual([[2, 48]]);
    // Seeded [0, 45); the window is now [2, 48): rows 45 to 47 enter, nothing else re-renders.
    expect(rendered).toEqual(['t45', 't46', 't47']); //
    // The recycled host joined the end of the DOM order, so reading order still follows rank.
    const ranks = [...container.querySelectorAll<HTMLElement>('[data-rowindex]')].map((el) =>
      Number(el.dataset.rowindex)
    );
    expect(ranks).toEqual(Array.from({ length: 46 }, (_, i) => i + 2));
  });

  it('scroll events that do not change the visible range do not re-request the window', () => {
    const { windows } = mount();
    for (let px = 0; px < 10; px++) {
      container.scrollTop = 400 + px; // ten events, all inside the same row
      container.dispatchEvent(new Event('scroll'));
    }
    expect(windows).toHaveLength(1); //
  });
});

describe('VirtualList — DOM work is bounded by the viewport, not the data', () => {
  const N = 10_000;
  const rows: Row[] = Array.from({ length: N }, (_, i) => ({ id: `t${i}`, title: `Task ${i}` }));
  const shownRanks = (): number[] =>
    [...container.querySelectorAll<HTMLElement>('[data-rowindex]')]
      .filter((el) => el.style.display !== 'none')
      .map((el) => Number(el.dataset.rowindex));

  it('the in-memory table recipe renders only the viewport, and scrolling shows the right rows', () => {
    let cellCalls = 0;
    const columns: TableColumn<Row>[] = [
      {
        key: 'title',
        header: 'Title',
        sortable: true,
        value: (r) => r.title,
        cell: (r) => {
          cellCalls++;
          return r.title;
        },
      },
    ];
    container = document.createElement('div');
    document.body.append(container);
    const table = createTable<Row>({
      caption: 'Tasks',
      columns,
      container,
      rowHeight: ROW_H,
      // Below the 20px header, 19 rows fill the 380px, and up to 20 show at once when the scroll is
      // not row-aligned: 20 visible + overscan 8 on each side = 36 hosts at most.
      viewportHeight: 400,
      rowId: (r) => r.id,
    });
    destroyTable = () => table.destroy();
    // Exactly the documented in-memory recipe: the whole result, no onWindowChange.
    const next = applyTableQuery(rows, table.query, columns);
    table.apply({ result: { count: next.length, rows: next, start: 0 }, type: 'reset' });

    const hosts = (): number => container.querySelectorAll('[data-rowindex]').length;
    expect(hosts()).toBeLessThanOrEqual(36); //
    expect(cellCalls).toBeLessThanOrEqual(36); //
    expect(shownRanks()).toEqual(Array.from({ length: 36 }, (_, i) => i));

    // Scroll so row 5000 is the first one on screen, with no host involved: the list re-slices
    // its own data, overscan included.
    container.scrollTop = 5000 * ROW_H;
    container.dispatchEvent(new Event('scroll'));
    expect(shownRanks()).toEqual(Array.from({ length: 36 }, (_, i) => 4992 + i)); //
    const row = container.querySelector<HTMLElement>('[data-rowindex="5000"]');
    expect(row?.textContent).toContain('Task 5000'); //
    expect(hosts()).toBeLessThanOrEqual(36); //
  });
});

describe('VirtualList — select-all costs the window, not the result', () => {
  const N = 50_000;
  const W = 45;
  const win = (start: number): Row[] =>
    Array.from({ length: W }, (_, i) => ({ id: `t${start + i}`, title: `Task ${start + i}` }));

  it('scrolling and live patches after Ctrl+A hand the host window-sized arrays', () => {
    let handed = 0;
    let lastIds: string[] | undefined;
    let lastAll: { readonly except: readonly string[] } | undefined;
    container = document.createElement('div');
    document.body.append(container);
    currentList = createVirtualList<Row>({
      container,
      rowHeight: ROW_H,
      columns: [{ key: 'id', cell: (r) => r.id }],
      viewportHeight: 600,
      rowId: (r) => r.id,
      onSelectionChange: (ranks, rows, ids, all) => {
        handed += ranks.length + rows.length + (ids?.length ?? 0);
        lastIds = ids;
        lastAll = all;
      },
    });
    currentList.apply({ type: 'reset', result: { rows: win(0), start: 0, count: N } });
    currentList.selectAll();
    handed = 0;
    // The user scrolls through 20 windows; the selection itself does not change.
    for (let i = 1; i <= 20; i++) {
      currentList.apply({ type: 'reset', result: { rows: win(i * W), start: i * W, count: N } });
    }
    // A collaborator inserts a new row at the top of the window; every row below shifts down one.
    const inserted: Row = { id: 'new', title: 'New task' };
    currentList.apply({
      type: 'patch',
      changes: [inserted, ...win(20 * W).slice(0, W - 1)].map((row, i) => ({
        pos: 20 * W + i,
        row,
      })),
      count: N + 1,
    });
    expect(handed).toBeLessThanOrEqual(21 * W * 2); //
    // The selection is the flag (every row, none excepted), and `ids` stays window-sized.
    expect(lastAll).toEqual({ except: [] });
    expect(lastIds).toHaveLength(W);
    expect(currentList.selectedRanks).toHaveLength(N + 1); // built on demand
  });
});
