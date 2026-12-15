// `evictProject`, the project-granular sibling of `evictWorkspace`.
//
// The property under test is confidentiality, so the assertions are per-table row counts before and
// after, with a second project seeded in every one of the same tables that must survive untouched.
// A test that only checked "some rows went" would pass against a partial eviction, which is the
// failure this primitive is shaped to prevent (see `projectEvictionOrder`).
//
// The DDL below is a minimal stand-in for five of the host app's client-store tables, carrying only the
// columns the resolution strategies name. The kernel is app-agnostic and must not import
// the host app; the host app checks separately, against a
// live `information_schema`, that these column names match the generated client schema.
import { describe, expect, it } from 'vitest';
import { asProjectId } from '@statebloom/core';
import { openEngine, type PgliteEngine } from './engine.js';
import {
  evictProject,
  projectEvictionOrder,
  type EvictProjectScopedTables,
  type ProjectPivot,
} from './evict.js';

const WS = '22222222-2222-4222-8222-222222222222';
const PROJECT_EVICTED = asProjectId('33333333-3333-4333-8333-333333333333');
const PROJECT_KEPT = asProjectId('77777777-7777-4777-8777-777777777777');

const T1A = '00000001-1111-4111-8111-111111111111';
const T1B = '00000002-1111-4111-8111-111111111111';
const T2A = '00000003-1111-4111-8111-111111111111';
const T2B = '00000004-1111-4111-8111-111111111111';

const SCHEMA = `
CREATE TABLE projects (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  name text NOT NULL
);
CREATE TABLE tasks (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  project_id uuid NOT NULL,
  title text NOT NULL
);
CREATE TABLE comments (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  task_id uuid NOT NULL,
  body text NOT NULL
);
CREATE TABLE task_status_events (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  task_id uuid NOT NULL,
  to_status text NOT NULL
);
CREATE TABLE task_dependencies (
  workspace_id uuid NOT NULL,
  blocker_task_id uuid NOT NULL,
  blocked_task_id uuid NOT NULL
);
`;

const TASK_PIVOT: ProjectPivot = {
  idColumn: 'id',
  projectColumn: 'project_id',
  table: 'tasks',
};

/**
 * The five entries, declared in the order that would break a naive `Object.entries` loop: `tasks`
 * first, before the three tables that resolve through it. `evictProject` derives its own order, so
 * this map must behave identically to any other permutation; the fixture states the "by
 * construction" claim as data.
 */
const SCOPED_TABLES: EvictProjectScopedTables = {
  tasks: { kind: 'direct', column: 'project_id' },
  projects: { kind: 'self', idColumn: 'id' },
  comments: { kind: 'via-pivot', column: 'task_id', pivot: TASK_PIVOT },
  task_status_events: { kind: 'via-pivot', column: 'task_id', pivot: TASK_PIVOT },
  task_dependencies: {
    kind: 'pivot-endpoints',
    columns: ['blocker_task_id', 'blocked_task_id'],
    pivot: TASK_PIVOT,
  },
};

const TABLES = [
  'comments',
  'projects',
  'task_dependencies',
  'task_status_events',
  'tasks',
] as const;

async function seed(): Promise<PgliteEngine> {
  const engine = await openEngine({ dataDir: 'memory://' });
  await engine.exec(SCHEMA);
  await engine.query(
    `INSERT INTO projects (id, workspace_id, name) VALUES ($1, $3, 'Evicted'), ($2, $3, 'Kept')`,
    [PROJECT_EVICTED, PROJECT_KEPT, WS]
  );
  await engine.query(
    `INSERT INTO tasks (id, workspace_id, project_id, title) VALUES
       ($1, $5, $6, 'evicted a'), ($2, $5, $6, 'evicted b'),
       ($3, $5, $7, 'kept a'),    ($4, $5, $7, 'kept b')`,
    [T1A, T1B, T2A, T2B, WS, PROJECT_EVICTED, PROJECT_KEPT]
  );
  // One row per project in each table that resolves through a task. Without these the ordering
  // failure below cannot be observed at all.
  await engine.query(
    `INSERT INTO comments (id, workspace_id, task_id, body) VALUES
       ('0000000a-1111-4111-8111-111111111111', $1, $2, 'on the evicted project'),
       ('0000000b-1111-4111-8111-111111111111', $1, $3, 'on the kept project')`,
    [WS, T1A, T2A]
  );
  await engine.query(
    `INSERT INTO task_status_events (id, workspace_id, task_id, to_status) VALUES
       ('0000000c-1111-4111-8111-111111111111', $1, $2, 'in_progress'),
       ('0000000d-1111-4111-8111-111111111111', $1, $3, 'in_progress')`,
    [WS, T1A, T2A]
  );
  // Three edges: one wholly inside the evicted project, one wholly inside the kept project, and one
  // crossing the boundary. An edge is usable only while both endpoints are visible, so the crossing
  // edge must go: a client left holding it would hold an edge naming a task it can no longer see.
  await engine.query(
    `INSERT INTO task_dependencies (workspace_id, blocker_task_id, blocked_task_id) VALUES
       ($1, $2, $3), ($1, $4, $5), ($1, $2, $4)`,
    [WS, T1A, T1B, T2A, T2B]
  );
  return engine;
}

async function countRows(engine: PgliteEngine, table: string): Promise<number> {
  const res = await engine.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM "${table}"`
  );
  return Number(res.rows[0]?.count ?? 0);
}

async function counts(engine: PgliteEngine): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of TABLES) out[table] = await countRows(engine, table);
  return out;
}

describe('evictProject', () => {
  it('deletes only the named project rows, per table, and leaves the other project intact', async () => {
    const engine = await seed();
    expect(await counts(engine)).toEqual({
      comments: 2,
      projects: 2,
      task_dependencies: 3,
      task_status_events: 2,
      tasks: 4,
    });

    await evictProject(engine, PROJECT_EVICTED, SCOPED_TABLES);

    // Per-table counts after eviction. Each number is the kept project's own rows and nothing else:
    // two tasks, one comment, one status event, one wholly-internal edge, one project row. The
    // crossing edge is gone with the evicted project's task.
    expect(await counts(engine)).toEqual({
      comments: 1,
      projects: 1,
      task_dependencies: 1,
      task_status_events: 1,
      tasks: 2,
    });

    // Not merely "one row survived": the survivor is the right one in every table.
    const survivingTasks = await engine.query<{ id: string }>(`SELECT id FROM tasks ORDER BY id`);
    expect(survivingTasks.rows.map((r) => r.id)).toEqual([T2A, T2B]);
    const survivingProjects = await engine.query<{ id: string }>(`SELECT id FROM projects`);
    expect(survivingProjects.rows.map((r) => r.id)).toEqual([PROJECT_KEPT]);
    const survivingEdges = await engine.query<{ blocked_task_id: string; blocker_task_id: string }>(
      `SELECT blocker_task_id, blocked_task_id FROM task_dependencies`
    );
    expect(survivingEdges.rows).toEqual([{ blocker_task_id: T2A, blocked_task_id: T2B }]);

    await engine.close();
  });

  it('deletes a CROSS-BOUNDARY edge when EITHER endpoint is in the evicted project', async () => {
    const engine = await seed();
    // Evicting the other project must remove the same crossing edge, from its other endpoint.
    await evictProject(engine, PROJECT_KEPT, SCOPED_TABLES);
    const edges = await engine.query<{ blocked_task_id: string; blocker_task_id: string }>(
      `SELECT blocker_task_id, blocked_task_id FROM task_dependencies`
    );
    expect(edges.rows).toEqual([{ blocker_task_id: T1A, blocked_task_id: T1B }]);
    await engine.close();
  });

  it('is idempotent — a retry after a partial failure deletes nothing more', async () => {
    const engine = await seed();
    await evictProject(engine, PROJECT_EVICTED, SCOPED_TABLES);
    const after = await counts(engine);
    await evictProject(engine, PROJECT_EVICTED, SCOPED_TABLES);
    expect(await counts(engine)).toEqual(after);
    await engine.close();
  });

  it('leaves every table untouched for a project id that holds no rows', async () => {
    const engine = await seed();
    const before = await counts(engine);
    await evictProject(engine, asProjectId('99999999-9999-4999-8999-999999999999'), SCOPED_TABLES);
    expect(await counts(engine)).toEqual(before);
    await engine.close();
  });
});

describe('projectEvictionOrder — the ordering constraint, enforced by construction', () => {
  it('deletes every table that resolves through `tasks` BEFORE `tasks` itself', () => {
    // `tasks` is declared first in SCOPED_TABLES. Taking the map's declaration order would delete
    // the rows that identify `comments`, `task_status_events` and `task_dependencies` before those
    // deletes ran, so all three would match nothing and the data would stay: a silent partial
    // eviction that looks like success.
    const order = projectEvictionOrder(SCOPED_TABLES);
    expect(order).toEqual([
      'comments',
      'projects',
      'task_dependencies',
      'task_status_events',
      'tasks',
    ]);
    for (const dependent of ['comments', 'task_dependencies', 'task_status_events']) {
      expect(order.indexOf(dependent)).toBeLessThan(order.indexOf('tasks'));
    }
  });

  it('orders a NEW entry correctly wherever it is appended, rather than trusting its position', () => {
    // A table appended after `tasks` must still be deleted before it. Position in the object
    // literal carries no meaning.
    const withAppendedEntry: EvictProjectScopedTables = {
      ...SCOPED_TABLES,
      task_followers: { kind: 'via-pivot', column: 'task_id', pivot: TASK_PIVOT },
    };
    const order = projectEvictionOrder(withAppendedEntry);
    expect(order.indexOf('task_followers')).toBeLessThan(order.indexOf('tasks'));
    expect(order.at(-1)).toBe('tasks');
  });

  it('throws on a resolution cycle rather than picking an order that under-deletes', () => {
    const cyclic: EvictProjectScopedTables = {
      a: {
        kind: 'via-pivot',
        column: 'b_id',
        pivot: { idColumn: 'id', projectColumn: 'p', table: 'b' },
      },
      b: {
        kind: 'via-pivot',
        column: 'a_id',
        pivot: { idColumn: 'id', projectColumn: 'p', table: 'a' },
      },
    };
    expect(() => projectEvictionOrder(cyclic)).toThrow(/resolution cycle among a, b/);
  });
});
