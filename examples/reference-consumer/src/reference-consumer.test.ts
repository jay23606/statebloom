// End-to-end proof that a non-task entity (`bookmarks`) rides the full kernel path (descriptor →
// projection → optimism overlay → mutation adapter → coordinator), driven entirely through the
// kernel's public API for a second, hypothetical app ("Marks"). This goes beyond the synthetic
// overlay unit test (the host app's `entity-overlay.test.ts`, raw SQL only): it exercises the write path
// (optimistic create + edit + conflict) against a fake server, and asserts the overlay projection
// reflects each optimistic state, then reconciles on the confirm→sync handoff.

import { afterEach, describe, expect, it } from 'vitest';
import { asEntityId, asIntentId } from '@statebloom/core';
import { createBookmarkIntent, renameBookmarkIntent } from './bookmark-app';
import { createReferenceConsumer, type ReferenceConsumer } from './bookmark-host';
import { createFakeBookmarkServer, type FakeBookmarkServer } from './fake-server';

const WS = '11111111-1111-1111-1111-111111111111';
const FOLDER = '22222222-2222-2222-2222-222222222222';
const B1 = '33333333-3333-3333-3333-333333333333';

let consumer: ReferenceConsumer | undefined;

afterEach(async () => {
  await consumer?.close();
  consumer = undefined;
});

async function boot(): Promise<{ app: ReferenceConsumer; server: FakeBookmarkServer }> {
  const server = createFakeBookmarkServer();
  const app = await createReferenceConsumer({ workspaceId: WS, send: server.send });
  consumer = app;
  return { app, server };
}

/** Create + flush + deliver an authoritative bookmark, leaving it synced at revision 1, no overlay. */
async function seedSyncedBookmark(
  app: ReferenceConsumer,
  server: FakeBookmarkServer
): Promise<void> {
  await app.coordinator.emit(
    createBookmarkIntent({
      id: asIntentId('aaaaaaaa-0000-0000-0000-000000000001'),
      bookmarkId: asEntityId(B1),
      workspaceId: WS,
      folderId: FOLDER,
      title: 'Kernel docs',
      url: 'https://example.test/docs',
      sortOrder: 0,
      ts: 1,
    })
  );
  await app.coordinator.flush();
  const head = server.head(B1);
  expect(head?.rev).toBe(1);
  await app.deliverBookmarks([
    {
      id: B1,
      workspace_id: WS,
      folder_id: FOLDER,
      title: 'Kernel docs',
      url: 'https://example.test/docs',
      sort_order: 0,
      revision: 1,
    },
  ]);
}

describe('reference consumer: bookmarks through the kernel public API', () => {
  it('an optimistic create surfaces in the overlay projection before the server confirms', async () => {
    const { app, server } = await boot();

    await app.coordinator.emit(
      createBookmarkIntent({
        id: asIntentId('aaaaaaaa-0000-0000-0000-000000000001'),
        bookmarkId: asEntityId(B1),
        workspaceId: WS,
        folderId: FOLDER,
        title: 'Kernel docs',
        url: 'https://example.test/docs',
        sortOrder: 0,
        ts: 1,
      })
    );

    // The overlay projection shows the not-yet-synced create as a synthesized optimistic row —
    // no base row exists yet, so this is the insert-overlay branch.
    const before = await app.queryBookmarks({ workspaceId: WS, folderId: FOLDER });
    expect(before.rows).toHaveLength(1);
    expect(before.rows[0]).toMatchObject({ id: B1, title: 'Kernel docs', optimistic: true });

    // The coordinator's in-memory projection agrees.
    const projected = app.coordinator.project(asEntityId(B1));
    expect(projected?.optimistic).toBe(true);
    expect(projected?.value.title).toBe('Kernel docs');

    // Server never saw it until flush.
    expect(server.head(B1)).toBeUndefined();
  });

  it('the create reconciles to exactly one authoritative row on the confirm→sync handoff', async () => {
    const { app, server } = await boot();
    await seedSyncedBookmark(app, server);

    const after = await app.queryBookmarks({ workspaceId: WS, folderId: FOLDER });
    expect(after.rows).toHaveLength(1);
    expect(after.rows[0]).toMatchObject({ id: B1, title: 'Kernel docs', optimistic: false });
    // The confirmed create intent was garbage-collected once base caught up (invariant I5).
    expect(app.coordinator.snapshot().intents).toHaveLength(0);
  });

  it('an optimistic rename overlays the projected title until it syncs', async () => {
    const { app, server } = await boot();
    await seedSyncedBookmark(app, server);

    await app.coordinator.emit(
      renameBookmarkIntent({
        id: asIntentId('bbbbbbbb-0000-0000-0000-000000000002'),
        bookmarkId: asEntityId(B1),
        title: 'Kernel guide',
        expectedRevision: 1,
        ts: 2,
      })
    );

    const overlaid = await app.queryBookmarks({ workspaceId: WS, folderId: FOLDER });
    expect(overlaid.rows[0]).toMatchObject({ title: 'Kernel guide', optimistic: true });

    await app.coordinator.flush();
    expect(server.head(B1)?.rev).toBe(2);
    await app.deliverBookmarks([
      {
        id: B1,
        workspace_id: WS,
        folder_id: FOLDER,
        title: 'Kernel guide',
        url: 'https://example.test/docs',
        sort_order: 0,
        revision: 2,
      },
    ]);

    const settled = await app.queryBookmarks({ workspaceId: WS, folderId: FOLDER });
    expect(settled.rows[0]).toMatchObject({ title: 'Kernel guide', optimistic: false });
    expect(app.coordinator.snapshot().intents).toHaveLength(0);
  });

  it('a stale rename surfaces a conflict instead of clobbering, and resolves cleanly', async () => {
    const { app, server } = await boot();
    await seedSyncedBookmark(app, server);

    // A first edit advances the server (and the synced base) to revision 2.
    await app.coordinator.emit(
      renameBookmarkIntent({
        id: asIntentId('bbbbbbbb-0000-0000-0000-000000000002'),
        bookmarkId: asEntityId(B1),
        title: 'Renamed by peer',
        expectedRevision: 1,
        ts: 2,
      })
    );
    await app.coordinator.flush();
    await app.deliverBookmarks([
      {
        id: B1,
        workspace_id: WS,
        folder_id: FOLDER,
        title: 'Renamed by peer',
        url: 'https://example.test/docs',
        sort_order: 0,
        revision: 2,
      },
    ]);

    // A second edit computed against the now-stale revision 1 must not be silently applied (I4).
    await app.coordinator.emit(
      renameBookmarkIntent({
        id: asIntentId('cccccccc-0000-0000-0000-000000000003'),
        bookmarkId: asEntityId(B1),
        title: 'Stale local edit',
        expectedRevision: 1,
        ts: 3,
      })
    );
    await app.coordinator.flush();

    expect(app.coordinator.hasConflict()).toBe(true);
    const conflicts = app.coordinator.listConflicts();
    expect(conflicts).toHaveLength(1);
    const conflict = conflicts[0];
    if (conflict === undefined) throw new Error('expected a surfaced conflict');
    expect(conflict.serverRevision).toBe(2);
    expect((conflict.serverValue as { title?: string }).title).toBe('Renamed by peer');

    // The overlay shows the authoritative value, never the clobbering edit.
    const projected = await app.queryBookmarks({ workspaceId: WS, folderId: FOLDER });
    expect(projected.rows[0]).toMatchObject({ title: 'Renamed by peer', optimistic: false });

    // Resolving the conflict clears it and GCs the rejected intent.
    await app.coordinator.resolveConflict(conflict.intentId);
    expect(app.coordinator.hasConflict()).toBe(false);
  });
});
