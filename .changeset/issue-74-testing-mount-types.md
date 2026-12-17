---
'@statebloom/testing': minor
---

`mount()` is typed from what you pass it (#74). `mount(tag)` returns a `MountHandle<HTMLElementTagNameMap[tag]>` for a tag listed in `HTMLElementTagNameMap`, the new `mount(Class)` creates the element with `new Class()` for a registered custom-element class and returns a `MountHandle` of its instance type, and `mountElement(el)` keeps `el`'s type. `MountHandle` takes the element type as an optional parameter (`MountHandle<E extends HTMLElement = HTMLElement>`), so existing annotations still compile. The README now explains where happy-dom differs from a browser for adopters: its three custom-element callback-order departures and its missing `attachInternals()`, which leaves `host.ariaDefaults` and `host.cssStates` without effect there. The Testing Library recipe defines its component and asserts with plain `expect`, without `@testing-library/jest-dom`.
