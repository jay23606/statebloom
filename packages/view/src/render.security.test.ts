// @vitest-environment happy-dom
// Pins the statements on the site's "Security model" page.
import { describe, expect, it } from 'vitest';
import * as view from './index.js';
import { html, render } from './index.js';
import { defineView } from './define-view.js';

const payload = '<img src=x onerror="window.__pwned = 1"><script>window.__pwned = 1</script>';

describe('html/render security model', () => {
  it('escapes a string interpolated as text content', () => {
    const c = document.createElement('div');
    render(html`<p>${payload}</p>`, c);
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('script')).toBeNull();
    expect(c.querySelector('p')?.textContent).toBe(payload);
  });

  it('keeps a string bound to an attribute inside that attribute', () => {
    const c = document.createElement('div');
    const value = '"><img src=x onerror=alert(1)>';
    render(html`<p title=${value}>x</p>`, c);
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('p')?.getAttribute('title')).toBe(value);
  });

  it('does not let a bound value create an event-handler attribute', () => {
    const c = document.createElement('div');
    render(html`<p data-x=${'1" onclick="x'}>x</p>`, c);
    expect(c.querySelector('p')?.hasAttribute('onclick')).toBe(false);
  });

  it('does not escape a URL attribute: javascript: values are written verbatim', () => {
    const c = document.createElement('div');
    render(html`<a href=${'javascript:alert(1)'}>x</a>`, c);
    expect(c.querySelector('a')?.getAttribute('href')).toBe('javascript:alert(1)');
  });

  it('does not escape a property binding: the value reaches the property as given', () => {
    const c = document.createElement('div');
    render(html`<p .title=${'<b>t</b>'}>x</p>`, c);
    expect((c.querySelector('p') as HTMLElement).title).toBe('<b>t</b>');
  });

  it('treats the template literal itself as trusted markup', () => {
    const c = document.createElement('div');
    render(html`<b>bold</b>`, c);
    expect(c.querySelector('b')?.textContent).toBe('bold');
  });

  it('re-exports no unsafeHTML/unsafeSVG directive', () => {
    const names = Object.keys(view).filter((k) => /unsafe/i.test(k));
    expect(names).toEqual([]);
  });

  it("projects inputs.content as the element's existing child nodes, not parsed strings", () => {
    const tag: `${string}-${string}` = `sec-content-${Math.random().toString(36).slice(2, 8)}`;
    defineView({
      tag,
      state: () => ({}),
      template: (_s, { content }) => html`<div class="host">${content}</div>`,
    });
    const el = document.createElement(tag);
    el.append(document.createTextNode(payload));
    document.body.append(el);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('.host')?.textContent).toBe(payload);
    el.remove();
  });

  it('a Node interpolated into a template is inserted as that node', () => {
    const c = document.createElement('div');
    const node = document.createElement('i');
    render(html`<p>${node}</p>`, c);
    expect(c.querySelector('p > i')).toBe(node);
  });
});
