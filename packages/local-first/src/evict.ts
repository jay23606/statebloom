// Permission/eviction: on access change, scoped rows are deleted so a revoked workspace's data can
// never surface in a projection. The workspace id is always a bound param.
import type { ProjectId, WorkspaceId } from '@statebloom/core';
import type { PgliteEngine } from './engine.js';

/**
 * The eviction allowlist: each workspace-scoped table mapped to the column holding its workspace
 * id. Injected by the consumer (as `SyncTableKeys` is in the host app) so this generic
 * kernel routine carries no app-specific table names. See the host app map in `app-bindings.ts`.
 */
export type EvictScopedTables = Record<string, string>;

export async function evictWorkspace(
  engine: PgliteEngine,
  workspaceId: WorkspaceId,
  scopedTables: EvictScopedTables
): Promise<void> {
  for (const [table, column] of Object.entries(scopedTables)) {
    await engine.query(`DELETE FROM "${table}" WHERE "${column}" = $1`, [workspaceId]);
  }
}

/**
 * Project-granular eviction.
 *
 * `evictWorkspace`'s `Record<table, column>` does not generalise to project scope, for a structural
 * reason: in a project-scoped map, one table is the project itself (`id`), some tables carry a
 * project column, and others reach one only through another table (a comment through its task, for
 * example). So a project-scoped entry has to declare a resolution strategy, not a column name.
 *
 * The pivot table is declared per entry rather than hard-coded, for the same reason
 * `EvictScopedTables` is injected: this routine names no app table.
 */
export interface ProjectPivot {
  /** The pivot's own primary key, matched against the dependent table's foreign key. */
  readonly idColumn: string;
  /** The pivot's project column, the one `direct` resolution uses on the pivot itself. */
  readonly projectColumn: string;
  /** The table that carries the project column the dependent rows reach through. */
  readonly table: string;
}

/**
 * How one table's rows are identified as belonging to a project.
 *
 * - `self`: the table is the project; `idColumn` is its primary key.
 * - `direct`: the table carries the project column outright.
 * - `via-pivot`: the table carries a foreign key into `pivot`, which carries the project column.
 * - `pivot-endpoints`: an edge table with two foreign keys into `pivot`. Deleted when either
 *   endpoint resolves to the project, not only when both do: an edge is unusable once either side
 *   is unreachable. Anything narrower leaves the client holding an edge that names a row it can no
 *   longer see.
 */
export type ProjectScopedResolution =
  | { readonly idColumn: string; readonly kind: 'self' }
  | { readonly column: string; readonly kind: 'direct' }
  | { readonly column: string; readonly kind: 'via-pivot'; readonly pivot: ProjectPivot }
  | {
      readonly columns: readonly [string, string];
      readonly kind: 'pivot-endpoints';
      readonly pivot: ProjectPivot;
    };

/** The project-scoped eviction allowlist. See the host app map in `eviction-classification.ts`. */
export type EvictProjectScopedTables = Readonly<Record<string, ProjectScopedResolution>>;

/**
 * The tables an entry must read to identify its own rows. A table that is read cannot be deleted
 * until every entry reading it has been deleted first; see {@link projectEvictionOrder}.
 */
function readsTables(resolution: ProjectScopedResolution): ReadonlyArray<string> {
  switch (resolution.kind) {
    case 'self':
    case 'direct':
      return [];
    case 'via-pivot':
    case 'pivot-endpoints':
      return [resolution.pivot.table];
  }
}

/**
 * Delete order is load-bearing, so it is derived here rather than taken from the map's declaration
 * order.
 *
 * Entries that resolve through a pivot need the pivot's rows to identify their own. Delete the
 * pivot first and those dependent deletes match nothing, so the data stays: a silent partial
 * eviction, which on a confidentiality path is the worst failure mode because it looks exactly like
 * success.
 *
 * Taking the order from `Object.entries` would make correctness depend on where an entry happens to
 * be appended. Instead the order is computed from the read dependencies the map itself declares: a
 * table is eligible for deletion only once no remaining entry still reads it. An entry added
 * anywhere in the map is therefore ordered correctly by construction, and a resolution cycle throws
 * rather than silently under-deleting. Ties are broken alphabetically so the emitted order is
 * deterministic and testable.
 */
export function projectEvictionOrder(
  scopedTables: EvictProjectScopedTables
): ReadonlyArray<string> {
  const remaining = new Map(Object.entries(scopedTables));
  const ordered: Array<string> = [];
  while (remaining.size > 0) {
    const ready = [...remaining.keys()]
      .filter(
        (table) =>
          ![...remaining].some(
            ([other, resolution]) => other !== table && readsTables(resolution).includes(table)
          )
      )
      .sort();
    if (ready.length === 0) {
      throw new Error(
        `evictProject: the project-scoped table map has a resolution cycle among ` +
          `${[...remaining.keys()].sort().join(', ')} — no deletion order can be safe.`
      );
    }
    for (const table of ready) {
      ordered.push(table);
      remaining.delete(table);
    }
  }
  return ordered;
}

/** The `IN (SELECT ...)` fragment that resolves a foreign key to the evicted project's pivot rows. */
function pivotSubquery(pivot: ProjectPivot): string {
  return `(SELECT "${pivot.idColumn}" FROM "${pivot.table}" WHERE "${pivot.projectColumn}" = $1)`;
}

/**
 * The DELETE for one entry. Table and column identifiers come from the compile-time constant map,
 * never from user input; the project id is always a bound param, as in `evictWorkspace`.
 */
function deleteStatement(table: string, resolution: ProjectScopedResolution): string {
  switch (resolution.kind) {
    case 'self':
      return `DELETE FROM "${table}" WHERE "${resolution.idColumn}" = $1`;
    case 'direct':
      return `DELETE FROM "${table}" WHERE "${resolution.column}" = $1`;
    case 'via-pivot':
      return `DELETE FROM "${table}" WHERE "${resolution.column}" IN ${pivotSubquery(resolution.pivot)}`;
    case 'pivot-endpoints': {
      const [first, second] = resolution.columns;
      const subquery = pivotSubquery(resolution.pivot);
      return `DELETE FROM "${table}" WHERE "${first}" IN ${subquery} OR "${second}" IN ${subquery}`;
    }
  }
}

/**
 * Delete every row belonging to one project, leaving the rest of the workspace in place.
 *
 * The narrow sibling of `evictWorkspace`: the primitive a host calls when the application's server
 * withdraws the user's access to one project.
 *
 * Idempotent, like `evictWorkspace`: every statement is a DELETE against an id, so a retry after a
 * partial failure is safe.
 */
export async function evictProject(
  engine: PgliteEngine,
  projectId: ProjectId,
  scopedTables: EvictProjectScopedTables
): Promise<void> {
  for (const table of projectEvictionOrder(scopedTables)) {
    const resolution = scopedTables[table];
    // `projectEvictionOrder` only ever emits keys it read out of this same map.
    if (resolution === undefined) continue;
    await engine.query(deleteStatement(table, resolution), [projectId]);
  }
}
