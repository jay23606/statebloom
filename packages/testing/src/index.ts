// @statebloom/testing — adopter-facing component testing kit: registry-safe fresh tags, fixture
// mount/cleanup, connect/disconnect/reconnect lifecycle helpers, and a synchronous-default-aware
// settle(). Dependency-free — no @statebloom/* runtime dependency, no bundled assertion/DOM-shim
// libraries — so it works against any custom element, under any test runner that exposes a global
// afterEach (registerAutoCleanup()) or lets the caller wire cleanup() into its own teardown hook.
//
// DOM shims (ResizeObserver/isContentEditable/<dialog>) are a separate, opt-in subpath —
// `@statebloom/testing/setup` — deliberately not re-exported here, so importing this entry never
// mutates any global.
export { freshTag } from './fresh-tag.js';
export { cleanup, mount, mountElement, registerAutoCleanup } from './mount.js';
export type { MountHandle, MountOptions } from './mount.js';
export { connect, disconnect, reconnect } from './lifecycle.js';
export { renderSnapshot } from './render-snapshot.js';
export type {
  RenderSnapshotDiffOptions,
  RenderSnapshotOptions,
  RenderSnapshotView,
} from './render-snapshot.js';
export { settle } from './settle.js';
