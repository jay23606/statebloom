---
'@statebloom/ui': patch
---

`tokens.css` is now generated from `tokens.json`, so the two can no longer disagree. Its custom
properties and values are unchanged. `tokens.json` marks the `shadow` group with
`app.statebloom.tailwind` `theme: true`, as the other `@theme` groups already were. The README
has a recipe for exporting the light, dark and high-contrast themes as modes to Figma Variables,
Tokens Studio or Style Dictionary (#81).
