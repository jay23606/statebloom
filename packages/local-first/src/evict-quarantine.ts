// Project revocation of the intent quarantine: which quarantined rows go with an evicted project.
// A quarantined row is `to_jsonb` of an `intents` row that failed the row contract, so any column may
// be missing, renamed or of the wrong type. It is read as untrusted JSON and never cast in SQL,
// where one bad value would fail the statement and roll back the whole eviction.
import type { EntityId, ProjectId } from '@statebloom/core';
import type { PgliteTransaction } from './engine.js';
import type { EvictProjectScopedTables, ProjectPivot } from './evict.js';
import { deleteQuarantinedIntents, readQuarantinedIntents } from './intent/quarantine.js';
import { isRecord } from './protocol.js';

type JsonRecord = Readonly<Record<string, unknown>>;

/** One write as attribution reads it: its entity, and every record that may name a project. */
interface LoggedWrite {
  readonly entity: string | undefined;
  readonly records: ReadonlyArray<JsonRecord>;
}

/** The projects an id belongs to. More than one when writes disagree about an unsynced entity. */
type Owners = Map<string, Set<string>>;

/** The column names a write can name its project by, from the project-scoped table map. */
interface AttributionColumns {
  /** Project columns: the value is a project id. */
  readonly direct: ReadonlySet<string>;
  /** An edge table's two pivot keys. */
  readonly edges: ReadonlyArray<readonly [string, string]>;
  /** Foreign keys into a pivot: the value is a pivot row's id. */
  readonly pivotKeys: ReadonlySet<string>;
}

/**
 * An id as attribution compares it, or `undefined` for a value that cannot be one. Lower-cased,
 * because a uuid column prints lower case while a payload keeps the case it was written in: an
 * upper-case id of the evicted project must not read as another project's.
 */
function idOf(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value !== '' ? value.toLowerCase() : undefined;
}

/** A project column's value: a non-empty string, as project ids are. Anything else names none. */
function projectNamed(value: unknown): string | undefined {
  return typeof value === 'string' ? idOf(value) : undefined;
}

/** A quarantined row: the row itself, its `change`, and the server row of a stored conflict. */
function quarantinedWrite(row: JsonRecord): LoggedWrite {
  const snapshot = row['conflict_snapshot'];
  return {
    entity: idOf(row['entity_id']),
    records: [row, row['change'], isRecord(snapshot) ? snapshot['value'] : undefined].filter(
      isRecord
    ),
  };
}

function attributionColumns(scopedTables: EvictProjectScopedTables): AttributionColumns {
  const direct = new Set<string>();
  const pivotKeys = new Set<string>();
  const edges: Array<readonly [string, string]> = [];
  for (const resolution of Object.values(scopedTables)) {
    if (resolution.kind === 'direct') direct.add(resolution.column);
    if (resolution.kind === 'via-pivot') pivotKeys.add(resolution.column);
    if (resolution.kind === 'pivot-endpoints') edges.push(resolution.columns);
    if (resolution.kind === 'via-pivot' || resolution.kind === 'pivot-endpoints') {
      direct.add(resolution.pivot.projectColumn);
    }
  }
  return { direct, edges, pivotKeys };
}

/**
 * One query per entity table and pivot, each returning the project of the rows whose id is in `$1`.
 * A set, since a pivot is usually an entry of the map too and yields the same query.
 */
function ownerQueries(scopedTables: EvictProjectScopedTables): ReadonlySet<string> {
  const queries = new Set<string>();
  const owned = (table: string, id: string, project: string): string =>
    `SELECT lower("${id}"::text) AS id, lower("${project}"::text) AS project FROM "${table}" ` +
    `WHERE lower("${id}"::text) = ANY($1::text[]) AND "${project}" IS NOT NULL`;
  const pivotRows = (pivot: ProjectPivot): string =>
    owned(pivot.table, pivot.idColumn, pivot.projectColumn);
  for (const [table, resolution] of Object.entries(scopedTables)) {
    switch (resolution.kind) {
      case 'self':
        queries.add(owned(table, resolution.idColumn, resolution.idColumn));
        break;
      case 'direct':
        if (resolution.idColumn !== null) {
          queries.add(owned(table, resolution.idColumn, resolution.column));
        }
        break;
      case 'via-pivot': {
        const { column, idColumn, pivot } = resolution;
        queries.add(pivotRows(pivot));
        if (idColumn !== null) {
          queries.add(
            `SELECT lower(d."${idColumn}"::text) AS id, lower(p."${pivot.projectColumn}"::text) AS project ` +
              `FROM "${table}" d JOIN "${pivot.table}" p ON p."${pivot.idColumn}" = d."${column}" ` +
              `WHERE lower(d."${idColumn}"::text) = ANY($1::text[]) AND p."${pivot.projectColumn}" IS NOT NULL`
          );
        }
        break;
      }
      case 'pivot-endpoints':
        queries.add(pivotRows(resolution.pivot));
        break;
    }
  }
  return queries;
}

function addOwner(owners: Owners, id: string, project: string): void {
  const projects = owners.get(id);
  if (projects === undefined) owners.set(id, new Set([project]));
  else projects.add(project);
}

/** The project of every id in `ids` that has a row in the project-scoped tables. */
async function syncedOwners(
  tx: PgliteTransaction,
  ids: ReadonlySet<string>,
  scopedTables: EvictProjectScopedTables
): Promise<Owners> {
  const owners: Owners = new Map();
  for (const sql of ownerQueries(scopedTables)) {
    const { rows } = await tx.query<{ id: string; project: string }>(sql, [[...ids]]);
    for (const row of rows) addOwner(owners, row.id, row.project);
  }
  return owners;
}

/**
 * The projects a write names through its columns: a project column's value, the project of the pivot
 * row a foreign key names, and an edge's projects once both endpoints resolve.
 */
function projectsNamed(
  { records }: LoggedWrite,
  columns: AttributionColumns,
  resolve: (id: string | undefined) => ReadonlySet<string>
): ReadonlySet<string> {
  const projects = new Set<string>();
  for (const record of records) {
    for (const column of columns.direct) {
      const project = projectNamed(record[column]);
      if (project !== undefined) projects.add(project);
    }
    for (const column of columns.pivotKeys) {
      for (const project of resolve(idOf(record[column]))) projects.add(project);
    }
    for (const [first, second] of columns.edges) {
      const from = resolve(idOf(record[first]));
      const to = resolve(idOf(record[second]));
      if (from.size > 0 && to.size > 0)
        for (const project of [...from, ...to]) projects.add(project);
    }
  }
  return projects;
}

const NO_PROJECTS: ReadonlySet<string> = new Set();

/**
 * Delete the quarantined rows an eviction of `projectId` must not leave readable. A row stays only
 * when it is attributable to another project and names nothing of this one:
 *
 * - It names this project when a top-level value of the row, of its `change` or of its conflict
 *   snapshot's `value`, under any column name, is the project's id or the id of one of its entities.
 * - It is attributable to another project when its entity's row belongs to one (so an edit whose
 *   `change` names no project is judged by its entity), when a project column names one, or when a
 *   pivot key names a row of one. An entity or pivot row that has not synced is resolved through the
 *   unsynced creates in `intents` and the other quarantined rows.
 *
 * Everything else, malformed rows included, cannot be attributed and is deleted. Must run before
 * the eviction deletes any row or intent, which is what attribution reads. A no-op when nothing was
 * ever quarantined.
 */
export async function purgeProjectQuarantine(
  tx: PgliteTransaction,
  projectId: ProjectId,
  entities: ReadonlyArray<EntityId>,
  scopedTables: EvictProjectScopedTables
): Promise<void> {
  const quarantined = (await readQuarantinedIntents(tx)).map(({ id, intent }) => ({
    id,
    ...quarantinedWrite(intent),
  }));
  if (quarantined.length === 0) return;

  const creates = (
    await tx.query<{ change: unknown; id: string }>(
      'SELECT entity_id::text AS id, change FROM intents WHERE expected_revision = 0'
    )
  ).rows.map(({ change, id }): LoggedWrite => ({
    entity: idOf(id),
    records: [change].filter(isRecord),
  }));

  const columns = attributionColumns(scopedTables);
  const ids = new Set<string>();
  const addId = (value: unknown): void => {
    const id = idOf(value);
    if (id !== undefined) ids.add(id);
  };
  for (const { records } of quarantined) {
    for (const record of records) Object.values(record).forEach(addId);
  }
  for (const { entity, records } of creates) {
    addId(entity);
    for (const record of records) {
      for (const column of columns.pivotKeys) addId(record[column]);
    }
  }

  const synced = await syncedOwners(tx, ids, scopedTables);
  // What the writes say about entities with no row. A synced row wins over them: an unsent move of
  // a synced entity does not change whose entity it is.
  const unsynced: Owners = new Map();
  const resolve = (id: string | undefined): ReadonlySet<string> =>
    id === undefined ? NO_PROJECTS : (synced.get(id) ?? unsynced.get(id) ?? NO_PROJECTS);
  const writes: ReadonlyArray<LoggedWrite> = [...quarantined, ...creates];
  // Project columns first: a pivot row carries one, so the pivot keys then resolve in one pass.
  for (const { entity, records } of writes) {
    for (const record of records) {
      for (const column of columns.direct) {
        const project = projectNamed(record[column]);
        if (project === undefined) continue;
        addOwner(unsynced, project, project);
        if (entity !== undefined) addOwner(unsynced, entity, project);
      }
    }
  }
  for (const write of writes) {
    if (write.entity === undefined) continue;
    for (const project of projectsNamed(write, columns, resolve)) {
      addOwner(unsynced, write.entity, project);
    }
  }

  const project = projectId.toLowerCase();
  const evicted = new Set([project, ...entities.map((id) => id.toLowerCase())]);
  const namesEvicted = (value: unknown): boolean => {
    const id = idOf(value);
    return id !== undefined && (evicted.has(id) || resolve(id).has(project));
  };
  const purged = quarantined.filter(
    (write) =>
      write.records.some((record) => Object.values(record).some(namesEvicted)) ||
      (resolve(write.entity).size === 0 && projectsNamed(write, columns, resolve).size === 0)
  );
  await deleteQuarantinedIntents(
    tx,
    purged.map(({ id }) => id)
  );
}
