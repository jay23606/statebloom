---
'@statebloom/view': minor
---

**Breaking:** `ComboboxElement` no longer handles Home and End. They move the text caret while the list is open, as in any text field, and no longer jump to the first or last option. Migration: use Arrow Up/Down to move the highlight. The input also drops `aria-activedescendant` when the list has no options, instead of pointing at an id that is not in the document.

**Breaking:** In a single `SelectElement`, Tab with the list open selects the highlighted option and moves focus on. It used to close the list and keep the previous value, as a native `<select>` on Windows and the APG select-only combobox do not. Migration: press Escape to close the list without choosing. A `multiple` select still only closes on Tab.

`SelectElement` adds Page Up and Page Down, which move the highlight ten items and stop at the ends, and Alt + Arrow Up, which selects the highlighted option and closes the list (it only closes a `multiple` select). The keys are listed in the `@statebloom/view` README.
