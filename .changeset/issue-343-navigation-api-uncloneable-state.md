---
'@statebloom/router': patch
---

`navigate()` of `createNavigationApiNavigator` throws a `DataCloneError` for a `state` that cannot be
cloned, as the other navigators do. It used to return normally without navigating and leave two
unhandled promise rejections (#343).
