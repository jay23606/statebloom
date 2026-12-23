---
'@statebloom/ui': patch
'@statebloom/view': patch
---

`sb-combobox` marks the selected option with a check mark, as `sb-select` does: a medium font weight
was the only mark, and fonts without that weight show no difference. Its "no matches" row is hidden
from assistive technology, which hears the same text from the live region, because a listbox may hold
only options. The indeterminate `progress()` bar keeps its stripes under forced colors with reduced
motion instead of showing an empty track (#409).
