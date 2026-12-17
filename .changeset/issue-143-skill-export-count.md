---
'@statebloom/view': patch
'create-statebloom': patch
---

The StateBloom skill's documented-export count is now stamped from the export index, the same source `llms.txt` uses, in both copies of the skill: the one in `@statebloom/view` and the scaffold template's. Before, the count was never stamped and had drifted behind the index. `check:generated` now compares both copies, so a hand edit to a count fails it.
