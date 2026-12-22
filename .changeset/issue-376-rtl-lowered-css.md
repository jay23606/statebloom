---
'@statebloom/ui': patch
'@statebloom/view': patch
---

Right-to-left mirroring of the switch, slider, menu submenu chevron and directional icons now
survives a default Vite build. The utilities no longer use `:dir(rtl)`, which a CSS minifier
rewrote into a `:lang()` list, so `<html dir="rtl" lang="en">` mirrored nothing; no `build.cssTarget`
is needed. They now read `dir="rtl"` and `dir="ltr"` ancestors, two levels deep: `dir="auto"` and
`rtl` inside `ltr` inside `rtl` no longer mirror these (#376).
