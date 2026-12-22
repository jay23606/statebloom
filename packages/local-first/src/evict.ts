// Permission/eviction: on access change, scoped rows are deleted so a revoked workspace's data can
// never surface in a projection. The workspace id is always a bound param.
import { asEntityId, type EntityId, type ProjectId, type WorkspaceId } from '@statebloom/core';
import type { PgliteEngine, PgliteTransaction } from './engine.js';
import { purgeProjectQuarantine } from './evict-quarantine.js';

/**
 * The eviction allowlist: each workspace-scoped table mapped to the column holding its workspace
 * id. Injected by the consumer (as `SyncTableKeys` is in the host app) so this generic
 * kernel routine carries no app-specific table names. See the host app map in `app-bindings.ts`.
 */
export type EvictScopedTables = Record<string, string>;

/**
 * Delete a workspace's rows from every table in `scopedTables`, in one transaction. The intent log
 * and the intent quarantine are not its concern: the write-path coordinator's `evictWorkspace` with
 * `'revoked'` deletes both.
 *
 * A failure or an interruption (a closed tab, a killed worker) rolls the whole eviction back, so
 * every row is still there and readable. Nothing records that it was under way and no boot resumes
 * it: the host must issue the eviction again until it resolves. Idempotent, so repeating it is safe.
 */
export async function evictWorkspace(
  engine: PgliteEngine,
  workspaceId: WorkspaceId,
  scopedTables: EvictScopedTables
): Promise<void> {
  await engine.transaction(async (tx) => {
    for (const [table, column] of Object.entries(scopedTables)) {
      await tx.query(`DELETE FROM "${table}" WHERE "${column}" = $1`, [workspaceId]);
    }
  });
}

/**
 * Project-granular eviction.
 *
 * `evictWorkspace`'s `Record<table, column>` does not generalise to project scope, for a structural
 * reason: in a project-scoped map, one table is the project itself (`id`), some tables carry a
 * project column, and others reach one only through another table (a comment through its task, for
 * example). So a project-scoped entry has to declare a resolution strategy; a column name is insufficient.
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
 *
 * Every `direct` and `via-pivot` entry names its entity key. The rows of a `self` table, and of a
 * `direct` or `via-pivot` table whose `idColumn` is a column name, are entities the intent log may
 * hold writes for, keyed by that column. A `direct` or `via-pivot` entry with `idColumn: null` is
 * still deleted but contributes no entities and no unsynced-create condition, and an edge table's
 * rows never do. The key is required rather than defaulted: a default of `'id'` fails the query on
 * a link table with no single id column (a `(task_id, user_id)` follower table, say) and rolls back
 * the whole eviction, and no default leaves the writes of an omitted entity table in the log after
 * a revocation. A create the server has not synced yet has no row, so its
 * project is read from its intent's `change` instead, which carries the full row under the same
 * column names, as the create overlay reads it.
 */
export type ProjectScopedResolution =
  | { readonly idColumn: string; readonly kind: 'self' }
  | { readonly column: string; readonly idColumn: string | null; readonly kind: 'direct' }
  | {
      readonly column: string;
      readonly idColumn: string | null;
      readonly kind: 'via-pivot';
      readonly pivot: ProjectPivot;
    }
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
 * The WHERE condition matching one entry's rows of the project. Table and column identifiers come
 * from the compile-time constant map, never from user input; the project id is always a bound
 * param, as in `evictWorkspace`.
 */
function projectRows(resolution: ProjectScopedResolution): string {
  switch (resolution.kind) {
    case 'self':
      return `"${resolution.idColumn}" = $1`;
    case 'direct':
      return `"${resolution.column}" = $1`;
    case 'via-pivot':
      return `"${resolution.column}" IN ${pivotSubquery(resolution.pivot)}`;
    case 'pivot-endpoints': {
      const [first, second] = resolution.columns;
      const subquery = pivotSubquery(resolution.pivot);
      return `"${first}" IN ${subquery} OR "${second}" IN ${subquery}`;
    }
  }
}

/** The entity key of an entry's rows; `undefined` when the entry names none (always so for an edge table). */
function entityKey(resolution: ProjectScopedResolution): string | undefined {
  return resolution.kind === 'pivot-endpoints' ? undefined : (resolution.idColumn ?? undefined);
}

/**
 * The condition matching an unsynced create of the project in the `intents` table, read from its
 * `change` as the create overlay reads a create (`expected_revision = 0`): for `direct`, its
 * project column; for `via-pivot`, a foreign key naming a pivot row of the project or a pivot
 * create of it; for `self`, the project's own create. `undefined` for an entry with no entity key.
 */
function projectCreates(resolution: ProjectScopedResolution): string | undefined {
  if (entityKey(resolution) === undefined) return undefined;
  switch (resolution.kind) {
    case 'self':
      return `entity_id::text = $1`;
    case 'direct':
      return `change->>'${resolution.column}' = $1`;
    case 'via-pivot': {
      const { pivot } = resolution;
      return (
        `change->>'${resolution.column}' IN (` +
        `SELECT "${pivot.idColumn}"::text FROM "${pivot.table}" WHERE "${pivot.projectColumn}"::text = $1 ` +
        `UNION SELECT entity_id::text FROM intents ` +
        `WHERE expected_revision = 0 AND change->>'${pivot.projectColumn}' = $1)`
      );
    }
    case 'pivot-endpoints':
      return undefined;
  }
}

/**
 * The entities of the project the intent log may hold writes for: the keys of its rows in every
 * entity table, and the entities of its creates not synced yet. Read before any row is deleted,
 * since a `via-pivot` table and an unsynced create of a dependent row both resolve through the
 * pivot's rows. One query per table and one for the creates: the project id is compared with each
 * table's own column type there, and with text in a `change` payload.
 */
async function projectEntities(
  tx: PgliteTransaction,
  projectId: ProjectId,
  scopedTables: EvictProjectScopedTables
): Promise<ReadonlyArray<EntityId>> {
  const ids = new Set<string>();
  const creates: string[] = [];
  for (const [table, resolution] of Object.entries(scopedTables)) {
    const key = entityKey(resolution);
    if (key !== undefined) {
      const rows = await tx.query<{ id: string }>(
        `SELECT "${key}"::text AS id FROM "${table}" WHERE ${projectRows(resolution)}`,
        [projectId]
      );
      for (const row of rows.rows) ids.add(row.id);
    }
    const create = projectCreates(resolution);
    if (create !== undefined) creates.push(`(${create})`);
  }
  if (creates.length > 0) {
    const rows = await tx.query<{ id: string }>(
      `SELECT entity_id::text AS id FROM intents WHERE expected_revision = 0 AND (${creates.join(' OR ')})`,
      [projectId]
    );
    for (const row of rows.rows) ids.add(row.id);
  }
  return [...ids].map((id) => asEntityId(id));
}

/**
 * Delete every row belonging to one project, every intent for its entities, and every quarantined
 * intent not known to be another project's, leaving the rest of the workspace in place.
 *
 * The narrow sibling of `evictWorkspace`: the primitive a host calls when the application's server
 * withdraws the user's access to one project. In one transaction it reads the project's entities
 * (see {@link ProjectScopedResolution}), deletes their rows in the store's `intents` table, queued
 * and unsent writes included, then deletes the project's rows table by table. It also deletes the
 * quarantined rows (`readQuarantinedIntents`) that name the project or one of its entities, and
 * those that cannot be attributed to any project, since they may hold the project's content; a row
 * attributable to another project stays (see `purgeProjectQuarantine`). The entities of the
 * project's quarantined creates count as its entities, and so do those of the logged creates that
 * depend on them, so their logged writes go too. It returns all those
 * entities: the host passes them to the write-path coordinator's `evictEntities`, which drops them
 * from its log in memory, so none of their writes is sent, overlays or is listed as a reject.
 *
 * Not covered: an edit of an entity that has no row here and whose create is neither in the log nor
 * in the quarantine (a confirmed create collected before its row synced, or a quarantined one the
 * user dismissed). Its `change` names only the fields it edits, so nothing ties it to the project;
 * it stays, and its server refuses it.
 *
 * Idempotent, like `evictWorkspace`, and like it a failure or an interruption rolls back the whole
 * eviction and the host must issue it again.
 */
export async function evictProject(
  engine: PgliteEngine,
  projectId: ProjectId,
  scopedTables: EvictProjectScopedTables
): Promise<ReadonlyArray<EntityId>> {
  const order = projectEvictionOrder(scopedTables);
  return engine.transaction(async (tx) => {
    const known = await projectEntities(tx, projectId, scopedTables);
    // First: attributing a quarantined row reads the rows and intents deleted below.
    const unsynced = await purgeProjectQuarantine(tx, projectId, known, scopedTables);
    const entities = [...new Set([...known, ...unsynced])];
    if (entities.length > 0) {
      // As text: a quarantined row's entity id need not be a value of the column's type.
      await tx.query('DELETE FROM intents WHERE entity_id::text = ANY($1::text[])', [entities]);
    }
    for (const table of order) {
      const resolution = scopedTables[table];
      // `projectEvictionOrder` only ever emits keys it read out of this same map.
      if (resolution === undefined) continue;
      await tx.query(`DELETE FROM "${table}" WHERE ${projectRows(resolution)}`, [projectId]);
    }
    return entities;
  });
}
