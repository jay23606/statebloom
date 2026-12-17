// @vitest-environment node
//
// The keyboard helpers against real Chromium tab order: happy-dom moves no focus on Tab, so only a
// browser shows what these report. Each test loads its own fixture page.
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { expectFocusContained, expectTabWalk, focusedStop, tabWalk } from './keyboard.js';

const STYLE = `<style>
  button { display: block; margin: 8px; }
  button:focus { outline: none; }
  button.ring:focus-visible { box-shadow: 0 0 0 2px blue; }
  button.outlined:focus-visible { outline: 2px solid blue; }
</style>`;

let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
});

beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 800, height: 600 } });
});

afterEach(async () => {
  await page?.close();
});

describe('tabWalk', () => {
  it('lists every stop once, in order, and finds nothing wrong on a clean page', async () => {
    await page.setContent(`${STYLE}<main id="main">
      <button class="ring">One</button><button class="outlined">Two</button>
      <button class="ring">Three</button></main>`);
    const stops = await expectTabWalk(page, { group: 'main' });
    expect(stops.map((stop) => stop.label)).toEqual([
      'button "One"',
      'button "Two"',
      'button "Three"',
    ]);
    expect(stops.map((stop) => [stop.group, stop.outline, stop.indicator])).toEqual([
      ['main', false, true],
      ['main', true, true],
      ['main', false, true],
    ]);
  });

  it('reports a stop that shows no focus, one outside the viewport, and a second stop in a composite', async () => {
    await page.setContent(`${STYLE}
      <button class="ring">Visible</button>
      <button>Plain</button>
      <button class="ring" style="position: absolute; left: -9999px">Offscreen</button>
      <div role="listbox" aria-label="Fruit">
        <button class="ring" role="option">Apple</button>
        <button class="ring" role="option">Pear</button>
      </div>`);
    const { stops, problems } = await tabWalk(page);
    expect(stops).toHaveLength(5);
    expect(problems.map((problem) => [problem.kind, problem.stop?.label])).toEqual([
      ['indicator', 'button "Plain"'],
      ['viewport', 'button "Offscreen"'],
      ['composite', 'button[role=option] "Pear"'],
    ]);
  });

  it('with indicator "outline", accepts only an outline', async () => {
    await page.setContent(
      `${STYLE}<button class="ring">Ring</button><button class="outlined">Outline</button>`
    );
    const { problems } = await tabWalk(page, { indicator: 'outline' });
    expect(problems.map((problem) => [problem.kind, problem.stop?.label])).toEqual([
      ['indicator', 'button "Ring"'],
    ]);
  });

  it('reports focus that falls to <body> before the end of the page', async () => {
    await page.setContent(`${STYLE}
      <button class="ring">First</button>
      <button class="ring" id="drop">Drop</button>
      <button class="ring">Last</button>
      <script>
        document.getElementById('drop').addEventListener('keydown', (event) => {
          if (event.key !== 'Tab') return;
          event.preventDefault();
          event.target.blur();
        });
      </script>`);
    const { stops, problems } = await tabWalk(page);
    expect(stops.map((stop) => stop.label)).toEqual([
      'button "First"',
      'button#drop "Drop"',
      'button "Last"',
    ]);
    expect(problems.map((problem) => [problem.kind, problem.stop?.label])).toEqual([
      ['body', 'button#drop "Drop"'],
    ]);
  });

  it('reports a trap: Tab sent back to an earlier stop', async () => {
    await page.setContent(`${STYLE}
      <button class="ring">First</button>
      <button class="ring" id="back">Second</button>
      <button class="ring" id="trap">Third</button>
      <button class="ring">Never reached</button>
      <script>
        document.getElementById('trap').addEventListener('keydown', (event) => {
          if (event.key !== 'Tab') return;
          event.preventDefault();
          document.getElementById('back').focus();
        });
      </script>`);
    await expect(expectTabWalk(page)).rejects.toThrow(
      /trap: button#back "Second": Tab came back to stop 2 after stop 3/
    );
  });
});

describe('expectFocusContained', () => {
  const dialog = (wrap: boolean): string => `${STYLE}
    <button class="ring">Outside before</button>
    <div id="box">
      <button class="ring" id="a">A</button><button class="ring" id="b">B</button>
    </div>
    <button class="ring">Outside after</button>
    <script>
      if (${wrap}) {
        document.getElementById('b').addEventListener('keydown', (event) => {
          if (event.key !== 'Tab' || event.shiftKey) return;
          event.preventDefault();
          document.getElementById('a').focus();
        });
      }
    </script>`;

  it('resolves with one full cycle when Tab wraps inside the container', async () => {
    await page.setContent(dialog(true));
    await page.focus('#a');
    const stops = await expectFocusContained(page, '#box');
    expect(stops.map((stop) => stop.label)).toEqual(['button#a "A"', 'button#b "B"']);
  });

  it('throws when Tab moves focus out of the container', async () => {
    await page.setContent(dialog(false));
    await page.focus('#a');
    await expect(expectFocusContained(page, '#box')).rejects.toThrow(
      'after 2 press(es) of Tab focus left #box: it is on button "Outside after"'
    );
  });

  it('throws when focus does not start inside the container', async () => {
    await page.setContent(dialog(true));
    await expect(expectFocusContained(page, '#box')).rejects.toThrow(
      'focus is not inside #box to begin with: it is on <body>'
    );
  });
});

describe('focusedStop', () => {
  it('describes the focused element through a shadow root, and null on <body>', async () => {
    await page.setContent(`<div id="host"></div><script>
      const root = document.getElementById('host').attachShadow({ mode: 'open' });
      root.innerHTML = '<button aria-label="Inner">x</button>';
    </script>`);
    expect(await focusedStop(page)).toBeNull();
    await page.evaluate(() =>
      document.getElementById('host')?.shadowRoot?.querySelector('button')?.focus()
    );
    expect((await focusedStop(page))?.label).toBe('button "Inner"');
  });
});
