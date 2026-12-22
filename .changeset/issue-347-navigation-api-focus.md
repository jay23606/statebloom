---
'@statebloom/router': patch
---

`createNavigationApiNavigator` no longer moves focus to `<body>` on a navigation it intercepts, so a focused field, such as a filter bound to the query, keeps focus across push, replace and traversal. `createRouteTransition` remains the way to move focus on a route change (#347).
