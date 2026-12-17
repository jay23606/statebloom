// The React host: a React 19 tree embedding one StateBloom element whose entire state lives in the
// kernel intent-log store, not in React. React never reads, writes, or re-renders the element's
// subtree; it only places the tag. Everything the element shows (optimistic overlay, a reject listed
// with Retry and Discard, time-travel) is provided by the kernel and `@statebloom/ui`, not by this
// host.
//
// The element is placed via `createElement(KERNEL_TODO_TAG)` rather than a literal
// `<sb-kernel-todo>` JSX tag: a JSX intrinsic tag must be a compile-time string literal, which would
// drift from the exported constant without any error. Threading the constant keeps them in
// lockstep (framework-interop-conformance's React host does the same).
import { createElement } from 'react';
import type { JSX } from 'react';
import { defineKernelTodo, KERNEL_TODO_TAG } from './kernel-todo.js';

defineKernelTodo();

export function TodoKernelField(): JSX.Element {
  return (
    <div>
      <h1>React app consuming the StateBloom kernel data layer</h1>
      <p>
        The todo below is a real custom element (<code>{KERNEL_TODO_TAG}</code>) backed by an
        in-memory kernel store (<code>createLocalStore</code>). Toggle it for an optimistic write,
        then <em>Confirm</em> or <em>Force reject</em> the server verdict. A rejected change is
        listed with <em>Retry</em>, which writes it again, and <em>Discard</em>. Then scrub the
        time-travel slider. This React host provides none of that — it only places the element.
      </p>
      {createElement(KERNEL_TODO_TAG)}
    </div>
  );
}
