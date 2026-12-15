---
'@statebloom/view': patch
---

Fix compound parts that connect before their Root provides: a part whose tag is defined before its Root's (the Root still an undefined element when the part upgrades), or whose Root's `ContextProvider` is attached later, now joins the Root once it provides instead of staying unattached. A `ContextConsumer` whose request no provider answered waits until a matching provider around it connects, then is answered once, by the nearest provider; one that disconnects first stops waiting. `ContextProvider` announces itself with the protocol's `context-provider` event on connect, which `@lit/context`'s `ContextRoot` also replays its buffered requests on. A `sb-toggle` that started standalone becomes grouped when its group is defined later.
