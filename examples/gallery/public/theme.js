// Applies `?theme=<id>` to <html data-theme> before the first paint. A classic script loaded from
// <head> blocks rendering until it has run; the module bundle (src/main.ts) runs only after the
// document is parsed. It is a separate file rather than an inline script, so the page works under
// `script-src 'self'`. An unknown or missing id means `system`. The list is the gallery's theme ids,
// in the order site/src/pages/components.astro offers them; src/theme.test.ts runs this file.
{
  const THEME_IDS = [
    'system',
    'light',
    'dark',
    'high-contrast',
    'dark-high-contrast',
    'latte',
    'frappe',
    'macchiato',
    'mocha',
  ];
  const requested = new URLSearchParams(location.search).get('theme');
  document.documentElement.dataset.theme = THEME_IDS.includes(requested) ? requested : 'system';
}
