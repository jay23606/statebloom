// Boot-timing instrumentation and budget. Phases: engine-ready, then schema-loaded, then
// first-query. The Playwright store-check gate asserts the total against the budget.
//
// Profile of a cold boot (asset cache primed by the harness warmup navigation), with every client
// table created eagerly:
//
//   engine-ready  ~870ms (≈56%)  PGlite WASM engine instantiation; fixed cost, not DDL.
//   schema-loaded ~610ms (≈40%)  DDL: 22 CREATE TABLE + 15 UNIQUE indexes.
//   first-query   ~15ms          SELECT 1.
//   (+ ~70ms createStore handshake), so wall-clock bootMs ~1.52–1.59s.
//
// Engine instantiation dominates, but the CREATE TABLE statements are the largest reducible cost.
// Table creation is therefore lazy: the boot path creates only the boot-critical schema
// (statebloom_meta and the `intents` log), and the lazy engine wrapper creates every other table
// the first time a query references it (see lazy-tables.ts). With the schema phase off the cold
// path, the remaining cost is essentially fixed engine instantiation, and the cold budget is 1500ms.
// Do not raise it without re-profiling; lowering it further would cut into necessary CI margin.
export const BOOT_BUDGET_MS = { cold: 1500, warm: 400 } as const;

export type BootPhase = 'engine-ready' | 'schema-loaded' | 'first-query';

export interface BootTiming {
  phases: Record<string, number>;
  totalMs: number;
}

export interface BootTimer {
  finish(): BootTiming;
  mark(phase: BootPhase): void;
}

export function createBootTimer(clock: () => number = () => performance.now()): BootTimer {
  const start = clock();
  const phases: Record<string, number> = {};
  return {
    mark(phase) {
      phases[phase] = clock() - start;
    },
    finish() {
      return { phases, totalMs: clock() - start };
    },
  };
}

export function withinBudget(totalMs: number, warm: boolean): boolean {
  return totalMs <= (warm ? BOOT_BUDGET_MS.warm : BOOT_BUDGET_MS.cold);
}
