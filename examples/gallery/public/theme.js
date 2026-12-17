// Applies `?theme=<id>` to <html data-theme> before the first paint. A classic script loaded from
// <head> blocks rendering until it has run; the module bundle (src/main.ts) runs only after the
// document is parsed. It is a separate file rather than an inline script, so the page works under
// `script-src 'self'`. An unknown or missing id means `system`. The list is the gallery's theme ids,
// in the order site/src/pages/components.astro offers them; src/theme.test.ts runs this file.
//
// `?dir=rtl` sets `dir="rtl"` on <html>, so the page and every overlay it opens (they hang off
// <body>) read right to left, which is how the mirrored arrow keys are tried. Any other value, or
// none, leaves the direction alone.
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
  const params = new URLSearchParams(location.search);
  const requested = params.get('theme');
  document.documentElement.dataset.theme = THEME_IDS.includes(requested) ? requested : 'system';
  if (params.get('dir') === 'rtl') document.documentElement.dir = 'rtl';
}
