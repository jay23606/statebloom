---
'@statebloom/testing': minor
---

New keyboard checks for a page in a real browser: `tabWalk(page, options?)` presses Tab through the page and reports each stop and every problem (no visible focus indicator, outside the viewport, a second Tab stop inside one composite widget, focus falling to `<body>` before the end, a trap); `expectTabWalk` throws on any of them; `expectFocusContained(page, selector)` throws when Tab moves focus out of a container such as a modal dialog; `focusedStop(page)` describes the focused element. They take a Playwright `Page` (any object with `keyboard.press` and `evaluate`) and add no dependency. Types: `KeyboardPage`, `FocusStop`, `TabWalkOptions`, `TabWalkProblem`, `TabWalkProblemKind`, `TabWalkResult`, `FocusContainmentOptions`. happy-dom and jsdom have no tab order, so these do not run there (#128).
