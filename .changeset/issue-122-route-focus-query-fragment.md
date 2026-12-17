---
'@statebloom/router': minor
'@statebloom/view': patch
'create-statebloom': patch
---

**Breaking:** `createRouteTransition().apply()` now dedupes on `pathname` alone, so a change of only the query string is no longer a navigation: it moves no focus, announces nothing and leaves `document.title` alone. A filter or sort order bound to the URL no longer loses focus to the page heading. `RouteTransitionOutcome.skipped` has a new value, `'search-only'`, for that case. Migration: pass `searchIsNavigation: true` to `createRouteTransition` if a query change shows a different view on the same path; `apply()` then dedupes on `pathname + search` as before, and a `switch` over `skipped` needs a `'search-only'` case.

`createHistoryNavigator` now moves focus to the fragment target after it scrolls there (`preventScroll`, with a transient `tabindex="-1"` on an element that is not already focusable), as a browser does for a fragment navigation. The next Tab continues from the section, not from the link that was activated. The `create-statebloom` scaffold gets a skip link and `<main id="main-content" tabindex="-1">`, and the agent skill's Routing row and the concepts page describe focus, title and announcement on navigation (#122).
