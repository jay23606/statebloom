// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { freshTag } from './fresh-tag.js';
import { cleanup, mount } from './mount.js';
import { connect, disconnect, reconnect } from './lifecycle.js';

afterEach(() => {
  cleanup();
});

describe('connect / disconnect', () => {
  it('connect() appends to document.body by default and fires connectedCallback', () => {
    const tag = freshTag();
    const log: string[] = [];
    customElements.define(
      tag,
      class extends HTMLElement {
        connectedCallback(): void {
          log.push('connected');
        }
      }
    );
    const el = document.createElement(tag);
    connect(el);
    expect(document.body.contains(el)).toBe(true);
    expect(log).toEqual(['connected']);
    disconnect(el);
  });

  it('connect() appends to an explicit parent when given', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const parent = document.createElement('section');
    document.body.append(parent);
    const el = document.createElement(tag);
    connect(el, parent);
    expect(parent.contains(el)).toBe(true);
  });

  it('disconnect() removes the element and fires disconnectedCallback', () => {
    const tag = freshTag();
    const log: string[] = [];
    customElements.define(
      tag,
      class extends HTMLElement {
        disconnectedCallback(): void {
          log.push('disconnected');
        }
      }
    );
    const el = document.createElement(tag);
    connect(el);
    disconnect(el);
    expect(document.body.contains(el)).toBe(false);
    expect(log).toEqual(['disconnected']);
  });
});

describe('reconnect', () => {
  it('re-fires connectedCallback and disconnectedCallback in the right order', () => {
    const tag = freshTag();
    const log: string[] = [];
    customElements.define(
      tag,
      class extends HTMLElement {
        connectedCallback(): void {
          log.push('connected');
        }
        disconnectedCallback(): void {
          log.push('disconnected');
        }
      }
    );
    const handle = mount(tag);
    expect(log).toEqual(['connected']);

    reconnect(handle.el);
    expect(log).toEqual(['connected', 'disconnected', 'connected']);
    expect(document.body.contains(handle.el)).toBe(true);
  });

  it('re-attaches a controller that (dis)connects itself alongside the host element', () => {
    // A minimal stand-in for a "controller" pattern (attach on connect, detach on disconnect) —
    // dependency-free, so this does not reach for @statebloom/view's real ReactiveController.
    let attachCount = 0;
    let detachCount = 0;
    const controller = {
      attach(): void {
        attachCount += 1;
      },
      detach(): void {
        detachCount += 1;
      },
    };

    const tag = freshTag();
    customElements.define(
      tag,
      class extends HTMLElement {
        connectedCallback(): void {
          controller.attach();
        }
        disconnectedCallback(): void {
          controller.detach();
        }
      }
    );
    const handle = mount(tag);
    expect(attachCount).toBe(1);
    expect(detachCount).toBe(0);

    reconnect(handle.el);
    expect(attachCount).toBe(2); // re-attached
    expect(detachCount).toBe(1); // detached exactly once in between
  });

  it('reconnects into a different parent when one is given', () => {
    const tag = freshTag();
    customElements.define(tag, class extends HTMLElement {});
    const parentA = document.createElement('section');
    const parentB = document.createElement('section');
    document.body.append(parentA, parentB);

    const el = document.createElement(tag);
    connect(el, parentA);
    expect(parentA.contains(el)).toBe(true);

    reconnect(el, parentB);
    expect(parentA.contains(el)).toBe(false);
    expect(parentB.contains(el)).toBe(true);
  });
});
