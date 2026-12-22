// @vitest-environment happy-dom
// Node only: replaces the `process` global, which a browser bundle does not read.
import { describe, expect, it } from 'vitest';
import { capture } from './diagnostics.js';
import { createTable } from './table.js';
import { createVirtualList } from './virtual-list.js';

type Row = { id: string };
const columns = [{ key: 'id', cell: (r: Row) => r.id }];

/** Runs `body` with `globalThis.process` replaced, restoring it afterwards. */
function withProcess(replacement: unknown, body: () => void): void {
  const g = globalThis as { process?: unknown };
  const saved = g.process;
  if (replacement === undefined) delete g.process;
  else g.process = replacement;
  try {
    body();
  } finally {
    g.process = saved;
  }
}

function mount(): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  return container;
}

const listOptions = (extra: object = {}) => ({
  columns,
  container: mount(),
  rowHeight: 20,
  ...extra,
});

describe('virtual list without a process global', () => {
  it('createVirtualList does not throw when `process` is undefined', () => {
    withProcess(undefined, () => {
      expect(() => createVirtualList<Row>(listOptions())).not.toThrow();
      expect(() => createVirtualList<Row>(listOptions({ onSelectionChange() {} }))).not.toThrow();
    });
  });

  it('createTable does not throw when `process` is undefined', () => {
    withProcess(undefined, () => {
      expect(() =>
        createTable<Row>({ caption: 'rows', columns, container: mount(), rowHeight: 20 })
      ).not.toThrow();
    });
  });

  it('createVirtualList does not throw when `process.env` is undefined', () => {
    withProcess({ env: undefined }, () => {
      expect(() => createVirtualList<Row>(listOptions({ onEditCommit() {} }))).not.toThrow();
    });
  });

  it('still emits the rank-identity diagnostic in development', () => {
    const cap = capture();
    try {
      withProcess({ env: { NODE_ENV: 'development' } }, () => {
        createVirtualList<Row>(listOptions({ onSelectionChange() {} }));
        createVirtualList<Row>(listOptions({ onEditCommit() {} }));
        createVirtualList<Row>(listOptions({ onSelectionChange() {}, rowId: (r: Row) => r.id }));
      });
      expect(cap.events.map((e) => e.code)).toEqual(['SB401', 'SB401']);
    } finally {
      cap.stop();
    }
  });

  it('rethrows an error that is not the missing-process ReferenceError', () => {
    const boom = new Error('boom');
    const env = {
      get NODE_ENV(): string {
        throw boom;
      },
    };
    withProcess({ env }, () => {
      expect(() => createVirtualList<Row>(listOptions())).toThrow(boom);
    });
    const refError = new ReferenceError('inner');
    const env2 = {
      get NODE_ENV(): string {
        throw refError;
      },
    };
    withProcess({ env: env2 }, () => {
      expect(() => createVirtualList<Row>(listOptions())).toThrow(refError);
    });
  });
});
