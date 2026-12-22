---
'@statebloom/local-first': patch
---

`evictProject` (`@statebloom/local-first/internal`) evicts the logged writes of a quarantined create in the revoked project when that create has a non-UUID id that a row in another table also has (#349). They stayed in the log, and could still be sent. While such a create is in the quarantine, the logged writes of the other row, which have the same id, are evicted too, as they already are for a create in the log. It also no longer treats two ids that differ only in case as one when it reads the quarantine, unless they are UUIDs.
