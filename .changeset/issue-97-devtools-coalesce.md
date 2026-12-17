---
'@statebloom/view': patch
'@statebloom/devtools': patch
---

`subscribeRenderStats` and `subscribeInspectable` now notify once per microtask turn instead of on every render, register or deregister, so mounting N views no longer copies the registry N times or re-renders the render HUD and inspector N times. The row of a `MountHost` with no `name` (`unnamed-host-N`) is removed when the host disconnects, so the render-stats registry no longer keeps an entry for every unnamed host that ever mounted. The inspector listens to the component registry only while it is open. Listeners that expected a synchronous call after the change now run one microtask later.
