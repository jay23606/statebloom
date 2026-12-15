// The shapes shared by the production gate (`flush-trace.ts`) and the dev-only implementation behind
// it (`flush-trace-impl.ts`). Types only, so importing them costs a production bundle nothing.
import type { SpanOptions, TraceSink } from '@statebloom/observe';

/** The trace a flush was scheduled from: observe's `activeTrace()` result, captured at schedule time. */
export interface FlushTrace {
  options: SpanOptions;
  sink: TraceSink;
}

/** Runs `commit` as the flush's `view:commit` span. */
export type RunCommit = (commit: () => void) => void;

export interface FlushTracer {
  /** The active trace, to hand to {@link FlushTracer.run} when the scheduled flush runs. */
  capture(): FlushTrace | undefined;
  /** Run a flush as a `view:flush` span of `trace`. `flush` gets `undefined` when the span was not recorded. */
  run<T>(trace: FlushTrace, params: unknown, flush: (runCommit: RunCommit | undefined) => T): T;
}
