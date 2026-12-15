// Dev-only spans for a scheduled render, joined to the trace of whatever scheduled it. The one module
// in this package that imports `@statebloom/observe`; `flush-trace.ts` loads it with a dynamic
// import inside a bare `process.env.NODE_ENV !== 'production'` branch, so a production bundle drops
// it with the import, and a page with no `process` never loads it.
//
// A host asks for the active trace when it schedules its flush (`FlushTracer.capture`, which is
// observe's `activeTrace`): that is `undefined` unless the schedule call runs synchronously inside a
// recorded `traced()` span, such as the store handle's `projection:frame` span delivering a frame to
// this view. When it is not, the flush records nothing. When it is, the later flush opens
//   `view:flush`   child of the span that scheduled it, `queuedMs` = the wait for the scheduler
//   `view:commit`  child of `view:flush`: the DOM commit itself
// so one trace reads input -> intent -> projection:frame -> view:flush -> view:commit.
import { activeTrace, startSpan, type SpanOptions, type TraceContext } from '@statebloom/observe';
import type { FlushTrace, FlushTracer, RunCommit } from './flush-trace-types.js';

const BOUNDARY = 'view';

/** Settings for a span that follows `trace`'s span: the same clocks and gate, and no queue time. */
function childOptions(trace: FlushTrace, parent: TraceContext): SpanOptions {
  const { enqueuedAt: _enqueuedAt, ...rest } = trace.options;
  return { ...rest, parent };
}

function runCommit(trace: FlushTrace, parent: TraceContext): RunCommit {
  const options = childOptions(trace, parent);
  return (commit) => {
    const span = startSpan(BOUNDARY, 'commit', {}, trace.sink, options);
    try {
      commit();
    } catch (thrown) {
      span?.fail(thrown);
      throw thrown;
    }
    span?.end();
  };
}

export const flushTracer: FlushTracer = {
  capture: activeTrace,
  run(trace, params, flush) {
    const span = startSpan(BOUNDARY, 'flush', params, trace.sink, trace.options);
    if (span === undefined) return flush(undefined);
    try {
      const result = flush(runCommit(trace, span.context));
      span.end();
      return result;
    } catch (thrown) {
      span.fail(thrown);
      throw thrown;
    }
  },
};
