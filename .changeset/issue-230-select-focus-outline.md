---
'@statebloom/view': patch
'@statebloom/ui': patch
---

A native `<select>` styled with `formClasses.select`, which `<sb-declarative-form>` renders for a field of kind `select`, now draws its focus indicator as an outline in the focus ring's width and colour instead of a `box-shadow` ring. Safari does not paint `box-shadow` on a natively drawn select, so it showed no focus indicator there. The indicator looks the same in other browsers and now also survives forced colors (#230).
