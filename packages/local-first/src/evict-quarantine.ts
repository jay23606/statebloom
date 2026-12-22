// Project revocation of the intent quarantine: which quarantined rows go with an evicted project, and
// which unsynced entities they tie to it. A quarantined row is `to_jsonb` of an `intents` row that
// failed the row contract, so any column may be missing, renamed or of the wrong type. It is read as
// untrusted JSON and never cast in SQL, where one bad value would fail the statement and roll back
// the whole eviction.
import { asEntityId, type EntityId, type ProjectId } from '@statebloom/core';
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

interface QuarantinedWrite extends LoggedWrite {
  /** False only for a row that says it is an edit: a malformed revision may be a create's. */
  readonly create: boolean;
  /** The quarantine entry's id. */
  readonly id: number;
}

/** The projects an id belongs to. More than one when writes disagree about an unsynced entity. */
type Owners = Map<string, Set<string>>;

/** The project-scoped columns a write can name its project by, from the table map. */
interface AttributionColumns {
  /** Every column below, and the row's own `entity_id`: the columns that hold ids. */
  readonly declared: ReadonlySet<string>;
  /** Project columns: the value is a project id. */
  readonly direct: ReadonlySet<string>;
  /** An edge table's two pivot keys. */
  readonly edges: ReadonlyArray<readonly [string, string]>;
  /** Foreign keys into a pivot: the value is a pivot row's id. */
  readonly pivotKeys: ReadonlySet<string>;
}

/** One row of an owner query. */
interface OwnerRow {
  readonly id: string;
  /** The pivot row a dependent row names; null for a table that carries its project itself. */
  readonly pivot: string | null;
  readonly project: string | null;
}

/**
 * The columns of an `intents` row that are about the write and never name its project. A store with
 * integer ids would otherwise match a project against a revision or a timestamp.
 */
const BOOKKEEPING_COLUMNS: ReadonlySet<string> = new Set([
  'audit_label',
  'expected_revision',
  'id',
  'server_revision',
  'status',
  'ts',
  'workspace_id',
]);

/**
 * An id as attribution compares it, or `undefined` for a value that cannot be one. Lower-cased, and
 * a UUID in any spelling Postgres reads (without hyphens, in braces) in its canonical one, because a
 * uuid column prints the canonical form while a payload keeps the one it was written in: another
 * spelling of the evicted project's id must not read as another project's.
 */
function idOf(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string' || value === '') return undefined;
  const id = value.toLowerCase();
  const hex = id.replace(/^\{(.*)\}$/, '$1').replaceAll('-', '');
  return /^[0-9a-f]{32}$/.test(hex)
    ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
    : id;
}

function quarantinedWrite(id: number, row: JsonRecord): QuarantinedWrite {
  const snapshot = row['conflict_snapshot'];
  const revision = row['expected_revision'];
  return {
    create: !(typeof revision === 'number' && revision > 0),
    entity: idOf(row['entity_id']),
    id,
    records: [
      Object.fromEntries(
        Object.entries(row).filter(([column]) => !BOOKKEEPING_COLUMNS.has(column))
      ),
      row['change'],
      isRecord(snapshot) ? snapshot['value'] : undefined,
    ].filter(isRecord),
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
  const declared = new Set(['entity_id', ...direct, ...pivotKeys, ...edges.flat()]);
  return { declared, direct, edges, pivotKeys };
}

/**
 * One query per entity table and pivot, each returning the {@link OwnerRow}s of the ids in `$1`.
 * They match ids with case, braces and hyphens dropped, which finds every spelling and may find a
 * few other ids too; the caller compares by {@link idOf}. A set, since a pivot is usually an entry
 * of the map too and yields the same query.
 */
function ownerQueries(scopedTables: EvictProjectScopedTables): ReadonlySet<string> {
  const queries = new Set<string>();
  const matches = (id: string): string =>
    `translate(lower(${id}::text), '{}-', '') = ANY($1::text[])`;
  const owned = (table: string, id: string, project: string): string =>
    `SELECT "${id}"::text AS id, "${project}"::text AS project, NULL::text AS pivot ` +
    `FROM "${table}" WHERE ${matches(`"${id}"`)}`;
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
            `SELECT d."${idColumn}"::text AS id, p."${pivot.projectColumn}"::text AS project, ` +
              `d."${column}"::text AS pivot FROM "${table}" d ` +
              `LEFT JOIN "${pivot.table}" p ON p."${pivot.idColumn}" = d."${column}" ` +
              `WHERE ${matches(`d."${idColumn}"`)}`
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

/**
 * What the project-scoped tables say about `ids`: the projects of those whose row resolves to one,
 * and the pivot key of each dependent row whose pivot has no row (or no project) here.
 */
async function syncedOwners(
  tx: PgliteTransaction,
  ids: ReadonlySet<string>,
  scopedTables: EvictProjectScopedTables
): Promise<{ dangling: ReadonlyArray<readonly [id: string, pivot: string]>; synced: Owners }> {
  const synced: Owners = new Map();
  const dangling: Array<readonly [string, string]> = [];
  const loose = [...ids].map((id) => id.replaceAll(/[{}-]/g, ''));
  for (const sql of ownerQueries(scopedTables)) {
    for (const row of (await tx.query<OwnerRow>(sql, [loose])).rows) {
      const id = idOf(row.id);
      const project = idOf(row.project);
      const pivot = idOf(row.pivot);
      if (id === undefined) continue;
      if (project !== undefined) addOwner(synced, id, project);
      else if (pivot !== undefined) dangling.push([id, pivot]);
    }
  }
  return { dangling, synced };
}

const NO_PROJECTS: ReadonlySet<string> = new Set();

/**
 * Delete the quarantined rows an eviction of `projectId` must not leave readable. A row stays only
 * when it is attributable to another project and names nothing of this one:
 *
 * - It names this project when a top-level value of the row, of its `change` or of its conflict
 *   snapshot's `value` is the project's id or the id of one of its entities. A string counts under
 *   any column but the row's bookkeeping ones (revisions, `ts`, ...). An all-digit value, number or
 *   string, counts only under a column the table map declares (or `entity_id`): with integer ids a
 *   priority or a count equals some project's id by chance.
 * - It is attributable to another project when its entity's row belongs to one (so an edit whose
 *   `change` names no project is judged by its entity), when a project column names one, or when a
 *   pivot key names a row of one. What has no synced row is resolved through the unsynced creates in
 *   `intents`, then the quarantined creates, then the quarantined edits: the first that names a
 *   project decides, so a move that was never sent does not change whose entity it is.
 *
 * Everything else, malformed rows included, cannot be attributed and is deleted.
 *
 * Returns the entities with no synced project that this resolves to the evicted one: those of its
 * quarantined creates, and of the logged creates that depend on them (a comment on a quarantined
 * task). The caller evicts their logged writes, which nothing ties to the project once the
 * quarantined row is gone. Must run before the eviction deletes any row or intent, which is what
 * attribution reads. A no-op when nothing was ever quarantined.
 */
export async function purgeProjectQuarantine(
  tx: PgliteTransaction,
  projectId: ProjectId,
  entities: ReadonlyArray<EntityId>,
  scopedTables: EvictProjectScopedTables
): Promise<ReadonlyArray<EntityId>> {
  const rows = await readQuarantinedIntents(tx);
  if (rows.length === 0) return [];
  const quarantined = rows.map(({ id, intent }) => quarantinedWrite(id, intent));
  const creates = (
    await tx.query<{ change: unknown; id: string }>(
      'SELECT entity_id::text AS id, change FROM intents WHERE expected_revision = 0'
    )
  ).rows.map(({ change, id }): LoggedWrite => ({
    entity: idOf(id),
    records: [change].filter(isRecord),
  }));
  const logged = (
    await tx.query<{ id: string }>('SELECT DISTINCT entity_id::text AS id FROM intents')
  ).rows.map((row) => row.id);

  const columns = attributionColumns(scopedTables);
  const ids = new Set<string>();
  const addId = (value: unknown): void => {
    const id = idOf(value);
    if (id !== undefined) ids.add(id);
  };
  logged.forEach(addId);
  for (const { records } of quarantined) {
    for (const record of records) Object.values(record).forEach(addId);
  }
  for (const { records } of creates) {
    for (const record of records) {
      for (const column of columns.declared) addId(record[column]);
    }
  }

  const project = idOf(projectId) ?? projectId;
  const { dangling, synced } = await syncedOwners(tx, ids, scopedTables);
  const danglingOwners: Owners = new Map();
  const evidence: ReadonlyArray<{ owners: Owners; writes: ReadonlyArray<LoggedWrite> }> = [
    { owners: new Map(), writes: creates },
    { owners: new Map(), writes: quarantined.filter((write) => write.create) },
    { owners: new Map(), writes: quarantined.filter((write) => !write.create) },
  ];
  // Strongest first.
  const tiers = [synced, danglingOwners, ...evidence.map(({ owners }) => owners)];
  const resolve = (value: unknown): ReadonlySet<string> => {
    const id = idOf(value);
    if (id === undefined) return NO_PROJECTS;
    return tiers.find((owners) => owners.has(id))?.get(id) ?? NO_PROJECTS;
  };
  // Project ids are strings, so any string names a project, one with no row here included. A number
  // does when it is the id of a project known here (an integer project column); else it is malformed.
  const projectNamed = (value: unknown): string | undefined => {
    const id = idOf(value);
    if (id === undefined || typeof value === 'string') return id;
    return id === project || synced.get(id)?.has(id) === true ? id : undefined;
  };

  // Project columns first: a pivot row carries one, so the pivot keys then resolve in one pass.
  for (const { owners, writes } of evidence) {
    for (const { entity, records } of writes) {
      for (const record of records) {
        for (const column of columns.direct) {
          const named = projectNamed(record[column]);
          if (named === undefined) continue;
          addOwner(owners, named, named);
          if (entity !== undefined) addOwner(owners, entity, named);
        }
      }
    }
  }
  for (const [id, pivot] of dangling) {
    for (const owner of resolve(pivot)) addOwner(danglingOwners, id, owner);
  }
  // Resolved in full before any is added, so the result does not depend on the order of the log.
  const dependents = evidence.flatMap(({ owners, writes }) =>
    writes.flatMap(({ entity, records }) =>
      entity === undefined
        ? []
        : records.flatMap((record) =>
            [...columns.pivotKeys].flatMap((column) =>
              [...resolve(record[column])].map((owner) => ({ entity, owner, owners }))
            )
          )
    )
  );
  for (const { entity, owner, owners } of dependents) addOwner(owners, entity, owner);

  const evicted = new Set([project, ...entities.map((id) => idOf(id))]);
  const namesEvicted = ([column, value]: [string, unknown]): boolean => {
    const id = idOf(value);
    if (id === undefined || (/^\d+$/.test(id) && !columns.declared.has(column))) return false;
    return evicted.has(id) || resolve(id).has(project);
  };
  const isAttributed = ({ entity, records }: LoggedWrite): boolean =>
    resolve(entity).size > 0 ||
    records.some(
      (record) =>
        [...columns.direct].some((column) => projectNamed(record[column]) !== undefined) ||
        [...columns.pivotKeys].some((column) => resolve(record[column]).size > 0) ||
        columns.edges.some((edge) => edge.every((column) => resolve(record[column]).size > 0))
    );
  await deleteQuarantinedIntents(
    tx,
    quarantined
      .filter(
        (write) =>
          !isAttributed(write) ||
          write.records.some((record) => Object.entries(record).some(namesEvicted))
      )
      .map(({ id }) => id)
  );

  // As the log spells them, since the caller matches them against it. An entity whose synced row
  // resolves is the caller's to evict: it read those rows itself.
  const spellings = [
    ...logged,
    ...rows.map(({ intent }) => intent['entity_id']).filter((id) => typeof id === 'string'),
  ];
  return [...new Set(spellings)]
    .filter((id) => !synced.has(idOf(id) ?? '') && resolve(id).has(project))
    .map((id) => asEntityId(id));
}
