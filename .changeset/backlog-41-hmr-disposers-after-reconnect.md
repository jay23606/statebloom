---
'@statebloom/view': patch
---

A `defineView` element that was removed (so its `host.addDisposer` work ran) and is then connected again now keeps the disposers registered after the reconnect until its next removal, instead of running each one as soon as it is registered. This covers a disposer added from a controller's `hostConnected` and, in development, the disposers of the generation a hot update derives for that element. Disposers that already ran do not run again, and a disposer registered while the element stays removed still runs at once.
