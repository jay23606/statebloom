// The worker wiring the README shows compiles as an application would compile it: strict, against the
// platform's own `Worker`, `BroadcastChannel` and `navigator.locks` types.
import ts from '@typescript/typescript6';
import { describe, expect, it } from 'vitest';
import readme from '../../README.md?raw';

const SRC = decodeURIComponent(new URL('..', import.meta.url).pathname);
const HEADING = '## Several tabs on one data directory\n';

// What the examples leave to the application.
const APPLICATION = {
  'store-core.ts': `import type { StoreCore, StoreEvent } from '@statebloom/local-first/internal';
export declare function createStoreCore(emit: (event: StoreEvent) => void): StoreCore;`,
  'app.d.ts': `declare const userId: string;
declare const workspaceId: import('@statebloom/core').WorkspaceId;
declare function startSync(store: import('@statebloom/local-first').StoreHandle): void;`,
};

function typeCheck(examples: Record<string, string>): string[] {
  const files = new Map(
    Object.entries({ ...APPLICATION, ...examples }).map(([name, text]) => [`${SRC}${name}`, text])
  );
  const options: ts.CompilerOptions = {
    exactOptionalPropertyTypes: true,
    lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noEmit: true,
    paths: {
      '@statebloom/local-first': [`${SRC}index.ts`],
      '@statebloom/local-first/internal': [`${SRC}internal.ts`],
    },
    skipLibCheck: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile, readFile } = host;
  host.fileExists = (path) => files.has(path) || fileExists(path);
  host.readFile = (path) => files.get(path) ?? readFile(path);
  host.getSourceFile = (path, languageVersion, ...rest) => {
    const text = files.get(path);
    if (text === undefined) return getSourceFile(path, languageVersion, ...rest);
    return ts.createSourceFile(path, text, languageVersion);
  };
  const program = ts.createProgram([...files.keys()], options, host);
  return [...files.keys()].flatMap((path) => {
    const source = program.getSourceFile(path);
    if (source === undefined) return [`${path} was not compiled`];
    return [
      ...program.getSyntacticDiagnostics(source),
      ...program.getSemanticDiagnostics(source),
    ].map((d) => `${path}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
  });
}

describe('the README worker wiring', () => {
  const section = readme.slice(readme.indexOf(HEADING) + HEADING.length).split('\n## ')[0] ?? '';
  const examples = [...section.matchAll(/^```ts\n([\s\S]*?)^```$/gm)].map(
    (match) => match[1] ?? ''
  );

  it('type-checks against the package entries', () => {
    expect(examples).toHaveLength(2);
    const [worker = '', page = ''] = examples;
    expect(worker).toContain('createMultiTabRuntime(');
    expect(typeCheck({ 'store.worker.ts': worker, 'page.ts': page })).toEqual([]);
  });

  it('would report an example that does not compile', () => {
    const wrong = `import { createMultiTabRuntime } from '@statebloom/local-first/internal';
createMultiTabRuntime({ emitToTab: () => {} });`;
    expect(typeCheck({ 'store.worker.ts': wrong })).toEqual([
      expect.stringContaining("Property 'createCore' is missing"),
    ]);
  });
});
