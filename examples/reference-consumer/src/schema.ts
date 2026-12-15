import type { ClientSchema } from '@statebloom/local-first';
// The reference consumer's own client DDL, handed to the kernel's `loadSchema` (the schema is an
// injected parameter, so the kernel carries no app tables). A real second consumer owns two kinds
// of table:
//
//   1. `intents` — the kernel's write-path log. This shape is a kernel contract: it is the table
//      `createPgliteIntentPersistence` writes every optimistic mutation to and `optimisticEntity`
//      overlays base rows from. A consumer must create it verbatim (columns/types as below).
//   2. its own domain tables — here a single `bookmarks` table for a hypothetical bookmark manager
//      ("Marks"), the non-task entity whose full descriptor → projection → overlay → mutation path
//      this example exercises.
//
// Formatted as blank-line-separated per-table blocks so the kernel loader splits it into small,
// crash-safe execs (see splitSchemaBlocks / partitionSchemaDdl in @statebloom/local-first's schema-loader).
const REFERENCE_SCHEMA_SQL = `-- reference-consumer client schema

CREATE TABLE intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  change jsonb NOT NULL,
  expected_revision integer NOT NULL,
  audit_label text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued', 'pending', 'confirmed', 'rejected', 'superseded', 'abandoned')),
  server_revision integer,
  conflict_snapshot jsonb,
  ts bigint NOT NULL
);
CREATE INDEX intents_entity_id_idx ON intents (entity_id);
CREATE INDEX intents_status_idx ON intents (status);
CREATE INDEX intents_workspace_id_idx ON intents (workspace_id);

CREATE TABLE bookmarks (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  folder_id uuid NOT NULL,
  title text NOT NULL,
  url text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  revision integer NOT NULL DEFAULT 0,
  deleted_at timestamptz
);
CREATE INDEX bookmarks_workspace_folder_idx ON bookmarks (workspace_id, folder_id);
`;

/**
 * The reference consumer's own schema version. The kernel stamps it with the DDL and compares it on
 * boot, so it is bumped here, with `REFERENCE_SCHEMA_SQL`, never in the kernel.
 */
export const REFERENCE_SCHEMA: ClientSchema = { sql: REFERENCE_SCHEMA_SQL, version: 1 };
