---
'@statebloom/view': minor
'@statebloom/testing': patch
---

`@statebloom/view/view` now exports `untrack`, `batch`, `onCleanup`, `readonly` and `live` (#73). SB203 and SB205 tell you to use `untrack()`, and a checkbox's `.checked` binding needs `live`; an import-map consumer of the lean entry had neither. The README documents the argument order of `defineView`'s `state(inputs, host)` and `template(state, inputs)`.

`freshTag()` from `@statebloom/testing` returns `` `${string}-${string}` ``, so its result passes to `defineView({ tag })` and `defineElement()` without a cast.

**Breaking:** `DefineViewOptions.tag` and the first parameter of `defineElement()` are typed `` `${string}-${string}` `` instead of `string`, so a tag without a dash (`defineView({ tag: 'counter' })`) is a type error rather than a registration failure at run time. A tag held in a variable typed `string` is rejected too. Migration: pass a string literal, annotate the variable or parameter as `` `${string}-${string}` ``, or build the tag with `tag()`.
