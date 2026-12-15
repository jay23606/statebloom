---
'@statebloom/view': patch
---

A `defineView` element whose `state()` attached a controller with `host.addController()` and then threw no longer keeps that controller. The retry on the next connect attaches it once instead of running a duplicate. Controllers attached from outside before connecting are kept.
