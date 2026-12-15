// Headless Table. Table does not re-implement virtualization, row selection, or grid keyboard
// navigation: virtual-list.ts already ships all of that (recycled/virtualized `role="grid"`, a
// `Column<Row>` config, a `role="columnheader"` header row, `role="gridcell"` cells with
// `aria-colindex`/`aria-colcount`, `aria-multiselectable` + row-level `aria-selected`
// multi-selection with `onSelect`/`onSelectionChange` hooks, roving grid keyboard nav, and a live
// region). Per ADR-0010 §5, a data/config-driven primitive stays a config-object factory rather than
// authored compound parts (nobody hand-authors 10k rows), so Table is `createTable(options)`
// composing `createVirtualList(options)` for the body.
//
// What Table adds over virtual-list:
//  1. Sortable column headers: the `aria-sort` affordance virtual-list lacks. Table augments the
//     header row virtual-list already renders: each sortable `role="columnheader"` gains an
//     `aria-sort` attribute and an operable `role="button"` affordance that cycles
//     none→ascending→descending→none on click and Enter/Space, firing `onSort(columnKey, direction)`.
//     Headless: Table never re-sorts the data; it emits the hook, and the consumer re-sorts and
//     feeds the new row order back through `apply()`. Single-sort: sorting one column resets every
//     other.
//  2. A caption: the grid's accessible name (`aria-label` on the `role="grid"` container).
//  3. Pass-through of virtual-list's selection/activate hooks and handle (via `TableHandle.list`),
//     so selection and grid keyboard nav are delegated, never reinvented.
//  4. Query state: column filters and a global search term, composed with the sort into one
//     readable `TableQuery`, and reflected as `data-filtered` on the affected headers. Headless in
//     the same sense as the sort: Table never filters the rows, and it emits no filter hook at all,
//     because it renders no filter controls and therefore has no filter gesture.
//
// It composes virtual-list as-is. Column alignment between the augmented header and the virtualized
// body is one shared `--vlist-cols` grid-template on the container, driven by `gridTemplateColumns`:
// virtual-list lays out the header and every data row as a CSS grid reading that property inline,
// so one template aligns them without any stylesheet.
import {
  type Column,
  type VirtualList,
  type VirtualListOptions,
  createVirtualList,
} from './virtual-list.js';
import type { ProjectionDelta } from '@statebloom/boundaries';

/** The two directed sort states a column can be in (the third, `none`, is the absence of a sort). */
export type SortDirection = 'ascending' | 'descending';

/** The single active sort (single-sort), or `null` when nothing is sorted. */
export interface TableSortState {
  columnKey: string;
  direction: SortDirection;
}

/**
 * Per-column value filters: column key → the values to keep. An absent key or an empty array
 * leaves the column unfiltered.
 */
export type TableColumnFilters = Readonly<Record<string, readonly string[]>>;

/**
 * What subset, in what order, this table currently shows: the single object a consumer hands to its
 * data layer (a backend query, or the opt-in in-memory `applyTableQuery`). `sort` reuses
 * {@link TableSortState} rather than restating it, so `query.sort` round-trips straight back into
 * {@link TableHandle.setSort}: one type per concept, so a sort state cannot come to mean two
 * different things on one handle.
 */
export interface TableQuery {
  columnFilters: TableColumnFilters;
  globalFilter: string;
  sort: TableSortState | null;
}

/** A virtual-list {@link Column} plus Table's per-column query flags. */
export interface TableColumn<Row> extends Column<Row> {
  /** Eligible for a consumer-owned value filter; enables `data-filtered` reflection on its header. */
  filterable?: boolean;
  /**
   * The closed set of values this column offers a filter control. Uses the same shape as
   * `CellEditor.options` (`virtual-list.ts`) so this package has one shape for enumerated column
   * values; a bare `string[]` would force every consumer that renders labels through i18n to carry
   * a parallel label map.
   */
  filterOptions?: ReadonlyArray<{ label: string; value: string }>;
  /** Participates in `globalFilter`; enables `data-filtered` reflection while a search is active. */
  searchable?: boolean;
  /** When true this column's header gets an `aria-sort` affordance operable by click + Enter/Space. */
  sortable?: boolean;
  /**
   * Comparable/filterable scalar for this column. Not `Column.cell`, which returns `unknown` (it may
   * be a lit-html result), and not `CellEditor.value`'s `string`: `number` keeps numeric columns off
   * a lexicographic ordering, and `null` must survive the accessor because a NULL has to sort last
   * in both directions; coercing it to `''` here would make that undecidable downstream. Required
   * only when using the in-memory row model; a server-backed consumer resolves the query in its
   * backend and omits this.
   */
  value?: (row: Row) => string | number | null;
}

/**
 * {@link createTable} options. A superset of {@link VirtualListOptions} (every field threads through
 * to the composed virtual-list) minus `columns` (widened to {@link TableColumn}), plus Table's
 * additional fields: `caption` (accessible name), `gridTemplateColumns` (header/body column
 * alignment), `onSort` (the sort hook), and optional controlled initial `sort`/`filters`/
 * `globalFilter` state.
 */
export interface TableOptions<Row> {
  /** Passed through to `VirtualListOptions.announce`: locale-aware live-region formatter. */
  announce?: (rank: number, count: number) => string;
  /** Accessible name for the grid (`aria-label` on the `role="grid"` container). */
  caption: string;
  columns: ReadonlyArray<TableColumn<Row>>;
  /** Scroll viewport; virtual-list decorates it into the `role="grid"` in place. */
  container: HTMLElement;
  /** Controlled initial column filters reflected as `data-filtered` at mount (like `sort`). */
  filters?: TableColumnFilters;
  /** Controlled initial global search term (like `sort`); `setGlobalFilter` moves it after. */
  globalFilter?: string;
  /**
   * CSS `grid-template-columns` shared by the header row and every data row so their columns align.
   * Set as the `--vlist-cols` custom property on the container; the header and each data row are
   * laid out inline as CSS grids reading it, so no stylesheet is needed for alignment. Omit
   * it for equal-width columns. Tracks must be content-independent (fixed lengths / `fr` /
   * `minmax(0, …)`), never `auto`/`max-content`: each row is its own independent grid, so only
   * content-independent tracks align across rows. Cells clip what does not fit; theming (colours,
   * borders, gaps, the sticky header's background) targets `[data-vlist]` in your own CSS.
   */
  gridTemplateColumns?: string;
  onActivate?: (rank: number, row: Row | null) => void;
  onEditCommit?: VirtualListOptions<Row>['onEditCommit'];
  onSelect?: (rank: number, row: Row | null) => void;
  /** See `VirtualListOptions.onSelectionChange`: `all` reports a select-all. */
  onSelectionChange?: VirtualListOptions<Row>['onSelectionChange'];
  /**
   * Fired when a sortable header is activated. `direction` cycles none→ascending→descending→none.
   * Headless: Table only emits; the consumer re-sorts the data and feeds the new order back through
   * `TableHandle.apply()`. `columnKey` is the activated column's `key`.
   */
  onSort?: (columnKey: string, direction: SortDirection | 'none') => void;
  onWindowChange?: (start: number, end: number) => void;
  overscan?: number;
  rowAttrs?: VirtualListOptions<Row>['rowAttrs'];
  rowHeight: number;
  rowId?: (row: Row) => string;
  rowTestId?: (row: Row) => string | undefined;
  /** Controlled initial sort reflected as `aria-sort` at mount; user clicks + `setSort` move it after. */
  sort?: TableSortState | null;
  viewportHeight?: number;
}

/**
 * The handle a host drives a Table through. `apply`/`destroy` mirror the composed virtual-list;
 * `list` is the virtual-list handle itself, so the full selection/edit API (`selectIndex`,
 * `toggleSelection`, `selectAll`, `beginEdit`, …) is delegated, not reinvented. `sort`/`setSort`
 * and `filters`/`globalFilter`/`setFilters`/`setGlobalFilter` expose the query state Table owns on
 * top, composed for reading as one {@link TableQuery}.
 */
export interface TableHandle<Row> {
  apply(delta: ProjectionDelta<Row>): void;
  destroy(): void;
  readonly filters: TableColumnFilters;
  readonly globalFilter: string;
  /** The composed virtual-list: selection, keyboard nav, and inline edit all live here. */
  readonly list: VirtualList<Row>;
  /**
   * Sort and both filter kinds as one object, for handing to a data layer. Read live: each read
   * returns a fresh snapshot of the current state, so a value read earlier never mutates under the
   * caller and a value read now is never stale (a cached object could only be one or the other).
   */
  readonly query: TableQuery;
  /**
   * Replace the column filters. Reflects `data-filtered`; emits nothing: the primitive renders no
   * filter controls, so there is no filter gesture, and a hook here could only ever fire in
   * response to the consumer's own call. (`setSort` likewise does not fire `onSort`.)
   */
  setFilters(next: TableColumnFilters): void;
  /** Replace the global search term. Reflects `data-filtered` on searchable headers; emits nothing. */
  setGlobalFilter(next: string): void;
  /** Programmatically set (or clear) the sort. Reflects `aria-sort`; does not fire `onSort`. */
  setSort(next: TableSortState | null): void;
  readonly sort: TableSortState | null;
}

/** Advance a single-sort state for the activated column: none→ascending→descending→none. */
function nextSortDirection(
  current: TableSortState | null,
  columnKey: string
): SortDirection | 'none' {
  if (!current || current.columnKey !== columnKey) return 'ascending';
  if (current.direction === 'ascending') return 'descending';
  return 'none';
}

/**
 * Build a headless Table that composes {@link createVirtualList} for the virtualized body and adds
 * sortable headers + a caption + selection pass-through. See the module header for the split.
 */
export function createTable<Row>(options: TableOptions<Row>): TableHandle<Row> {
  const { columns, container } = options;

  // ── Compose virtual-list for the body ──────────────────────────────────────
  // Thread every pass-through field explicitly (the exactOptionalPropertyTypes-safe spread idiom)
  // so an omitted optional never becomes an explicit `undefined`.
  const list = createVirtualList<Row>({
    columns,
    container,
    rowHeight: options.rowHeight,
    ...(options.overscan === undefined ? {} : { overscan: options.overscan }),
    ...(options.announce === undefined ? {} : { announce: options.announce }),
    ...(options.viewportHeight === undefined ? {} : { viewportHeight: options.viewportHeight }),
    ...(options.onActivate === undefined ? {} : { onActivate: options.onActivate }),
    ...(options.onSelect === undefined ? {} : { onSelect: options.onSelect }),
    ...(options.onSelectionChange === undefined
      ? {}
      : { onSelectionChange: options.onSelectionChange }),
    ...(options.onWindowChange === undefined ? {} : { onWindowChange: options.onWindowChange }),
    ...(options.onEditCommit === undefined ? {} : { onEditCommit: options.onEditCommit }),
    ...(options.rowId === undefined ? {} : { rowId: options.rowId }),
    ...(options.rowAttrs === undefined ? {} : { rowAttrs: options.rowAttrs }),
    ...(options.rowTestId === undefined ? {} : { rowTestId: options.rowTestId }),
  });

  // ── Caption: the grid's accessible name ────────────────────────────────────
  // virtual-list snapshots container attrs for restore on destroy but not aria-label, so Table owns
  // this attribute's full lifecycle (set here, removed in destroy()).
  container.setAttribute('aria-label', options.caption);

  // ── Column alignment: one shared grid-template on header + body ─────────────
  if (options.gridTemplateColumns !== undefined) {
    container.style.setProperty('--vlist-cols', options.gridTemplateColumns);
  }

  // ── Sortable headers ───────────────────────────────────────────────────────
  let currentSort: TableSortState | null = options.sort ?? null;
  interface SortableCell {
    cell: HTMLElement;
    key: string;
  }
  const sortableCells: SortableCell[] = [];
  const disposers: Array<() => void> = [];

  // ── Query state ────────────────────────────────────────────────────────────
  // Table stores and reflects the query; it never filters rows, just as it never re-sorts them
  // (module header). The consumer resolves the query and feeds the result back through `apply()`.
  let currentFilters: TableColumnFilters = options.filters ?? {};
  let currentGlobalFilter = options.globalFilter ?? '';

  interface FilterableCell {
    cell: HTMLElement;
    filterable: boolean;
    key: string;
    searchable: boolean;
  }
  // Collected in the same header pass as `sortableCells`, because the two capabilities are
  // independent: a searchable-but-not-sortable column (the `title` case) is invisible to
  // `sortableCells`, and a second pass would have to re-walk cells the sort pass has already
  // destructively rewritten with `replaceChildren`.
  const filterableCells: FilterableCell[] = [];

  // ADR-0008 `data-filtered` styling hook, per header cell, matching `data-sort`'s placement,
  // because both answer "what is this column doing?", not "what is this grid doing?". A column is
  // narrowed when it is `filterable` and its value set is non-empty, or when it is `searchable` and
  // a non-blank global search is running. Absent key, empty array, and a whitespace-only search all
  // count as unfiltered, so the reflection and the predicate can never disagree about what
  // "filtered" means.
  const applyFilterAttrs = (): void => {
    const searching = currentGlobalFilter.trim() !== '';
    for (const { cell, filterable, key, searchable } of filterableCells) {
      const active =
        (filterable && (currentFilters[key]?.length ?? 0) > 0) || (searchable && searching);
      if (active) cell.dataset.filtered = 'true';
      else delete cell.dataset.filtered;
    }
  };

  // Reflect `currentSort` onto every sortable header's `aria-sort` (single-sort: at most one is not
  // `none`). Also mirrors an ADR-0008 `data-sort` state attribute for styling.
  const applySortAttrs = (): void => {
    for (const { cell, key } of sortableCells) {
      const dir = currentSort && currentSort.columnKey === key ? currentSort.direction : 'none';
      cell.setAttribute('aria-sort', dir);
      if (dir === 'none') delete cell.dataset.sort;
      else cell.dataset.sort = dir;
    }
  };

  const cycle = (columnKey: string): void => {
    const dir = nextSortDirection(currentSort, columnKey);
    currentSort = dir === 'none' ? null : { columnKey, direction: dir };
    applySortAttrs();
    options.onSort?.(columnKey, dir);
  };

  // virtual-list renders its header row synchronously in its factory (a single `render()` call it
  // never re-runs), so the header cells already exist and augmenting them here is stable; this
  // composes at the DOM level without touching virtual-list.ts.
  const header = container.querySelector<HTMLElement>('[role="row"][aria-rowindex="1"]');
  if (header) {
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      if (!col) continue;
      if (!col.sortable && !col.filterable && !col.searchable) continue;
      const cell = header.querySelector<HTMLElement>(
        `[role="columnheader"][aria-colindex="${i + 1}"]`
      );
      if (!cell) continue;
      if (col.filterable === true || col.searchable === true) {
        filterableCells.push({
          cell,
          filterable: col.filterable === true,
          key: col.key,
          searchable: col.searchable === true,
        });
      }
      // Everything below is the sort affordance only. A filterable/searchable column that is not
      // sortable stops here deliberately: it has nothing to activate, so giving it a focusable
      // `role="button"` or an `aria-sort="none"` would be an a11y defect, not harmless extra markup.
      if (!col.sortable) continue;
      // A `role="button"` span (not a native <button>) owns both gestures with no double-fire: a
      // native button would synthesize a click from Enter/Space in browsers, double-cycling against
      // an explicit keydown handler. The span carries the header label as its accessible name.
      const button = document.createElement('span');
      button.setAttribute('role', 'button');
      button.tabIndex = 0;
      button.className = 'table-sort';
      button.textContent = cell.textContent ?? '';
      const onClick = (): void => cycle(col.key);
      const onKeydown = (e: KeyboardEvent): void => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        cycle(col.key);
      };
      button.addEventListener('click', onClick);
      button.addEventListener('keydown', onKeydown);
      cell.replaceChildren(button);
      sortableCells.push({ cell, key: col.key });
      disposers.push(() => {
        button.removeEventListener('click', onClick);
        button.removeEventListener('keydown', onKeydown);
      });
    }
    applySortAttrs(); // reflect any controlled initial sort
    applyFilterAttrs(); // …and any controlled initial filters/globalFilter
  }

  return {
    apply(delta) {
      list.apply(delta);
    },
    destroy() {
      for (const dispose of disposers) dispose();
      container.removeAttribute('aria-label');
      // Table owns `data-filtered`'s full lifecycle the way it owns `aria-label`'s: virtual-list
      // snapshots neither, so an undone Table must leave the header cells as it found them.
      for (const { cell } of filterableCells) delete cell.dataset.filtered;
      if (options.gridTemplateColumns !== undefined) container.style.removeProperty('--vlist-cols');
      list.destroy();
    },
    get filters() {
      return currentFilters;
    },
    get globalFilter() {
      return currentGlobalFilter;
    },
    list,
    get query(): TableQuery {
      return {
        columnFilters: currentFilters,
        globalFilter: currentGlobalFilter,
        sort: currentSort,
      };
    },
    setFilters(next) {
      currentFilters = next;
      applyFilterAttrs();
    },
    setGlobalFilter(next) {
      currentGlobalFilter = next;
      applyFilterAttrs();
    },
    setSort(next) {
      currentSort = next;
      applySortAttrs();
    },
    get sort() {
      return currentSort;
    },
  };
}
