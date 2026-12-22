---
'@statebloom/router': minor
---

Back and forward restore the scroll position of a view that mounts late. Return a promise from the `RouterNavigator.subscribe()` listener that settles once the view is in the document: `createHistoryNavigator` and `createNavigationApiNavigator` wait for it before they restore the position or scroll to a fragment (#301).

**Breaking:** a promise a `subscribe()` listener already returns, as an `async` listener does, is now waited for, and with `createNavigationApiNavigator` the navigation stays in progress until it settles. `createHistoryNavigator` stores the state passed to `navigate()` in an envelope in `history.state`. Migration: do not return a promise that may never settle, and read the state from `getLocation().state` instead of `history.state`.
