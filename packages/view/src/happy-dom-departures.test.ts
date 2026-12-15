// @vitest-environment happy-dom
//
// Pins the three ways happy-dom 21 departs from the DOM specification in custom-element lifecycle
// order, so the guidance in CONTRIBUTING.md ("Choosing a test environment") is re-examined the day
// one of them is fixed: a failure here means the departure is gone, so update that section and the
// jsdom pragmas that cite it. Each case's comment gives the order the specification requires
// (what jsdom produces).
import { describe, expect, it } from 'vitest';
import { freshTag } from '@statebloom/testing';

/** Define `tag` as an element that appends `label(el)` to `log` on every `connectedCallback`. */
function record(tag: string, log: string[], label: (el: HTMLElement) => string): void {
  customElements.define(
    tag,
    class extends HTMLElement {
      connectedCallback(): void {
        log.push(label(this));
      }
    }
  );
}

describe('happy-dom 21 departures from the DOM specification', () => {
  it('queues connectedCallback twice when it upgrades an element on connect', () => {
    const tag = freshTag('sb-test-hd');
    const log: string[] = [];
    const el = document.createElement(tag); // undefined, disconnected
    record(tag, log, () => 'connected');
    document.body.append(el); // the upgrade happens here
    el.remove();
    // Specification: ['connected'] (one call).
    expect(log).toEqual(['connected', 'connected']);
  });

  it('upgrades nested instances of one tag inner-first', () => {
    const tag = freshTag('sb-test-hd');
    const log: string[] = [];
    document.body.innerHTML = `<${tag} id="outer"><${tag} id="inner"></${tag}></${tag}>`;
    record(tag, log, (el) => el.id);
    document.body.replaceChildren();
    // Specification: ['outer', 'inner'] (tree order).
    expect(log).toEqual(['inner', 'outer']);
  });

  it("connects an appended subtree's children before its root", () => {
    const tag = freshTag('sb-test-hd');
    const log: string[] = [];
    record(tag, log, (el) => el.id);
    const root = document.createElement(tag);
    root.id = 'root';
    const child = document.createElement(tag);
    child.id = 'child';
    root.append(child);
    document.body.append(root);
    root.remove();
    // Specification: ['root', 'child'] (tree order).
    expect(log).toEqual(['child', 'root']);
  });
});
