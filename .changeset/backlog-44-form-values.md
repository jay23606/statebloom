---
'@statebloom/ui': minor
'@statebloom/view': minor
---

**Breaking:** `<sb-date-picker>` and `<sb-slider>` (`DatePickerElement`, `SliderElement`) submit
under the host's own non-empty `name` attribute when it is set. Before, `configuration.name`
overwrote that attribute, so the entries carried `configuration.name`, and a host `name` without a
`configuration.name` submitted nothing. Now `configuration.name` is reflected onto the host only
while the host has no `name`, so a form never holds the value twice, and adding, changing or
removing the host's `name` later renames the entries at once, including the `{name}-start` /
`{name}-end` and `{name}-lower` / `{name}-upper` pairs of a range.
Migration: a handler that read the entry under `configuration.name` while the host also had a
different `name` reads it under the host's `name`; set only the one name you want submitted.

**Breaking:** a `multiple` `<sb-select>` (`SelectElement`) submits nothing when its `name` is empty,
as the platform does for every control; before, it submitted one entry per value under the empty
name. Renaming or removing its `name`, or toggling `multiple`, now rebuilds the submitted entries at
once; before, they kept the old name or shape until the selection changed.
Migration: give a `multiple` select a non-empty `name` to submit its values.

**Breaking:** `FormAssociatedElement`'s default `serializeCommitValue` submits a string commit value
as the raw string and a bigint as its decimal string, the way a native control submits its value,
instead of their JSON (`"text"`, with the quotes). An object commit value is still JSON. The
restorable state is unchanged, so a state stored by an earlier version still restores.
Migration: a handler that parsed the submitted value of a subclass with a string commit value
(`JSON.parse(value)`) reads the string directly.

`FormAssociatedElement.requestRender()` is now `protected`: a subclass whose template reads something
the base does not track, such as an observed host attribute, re-renders through it. `<sb-input>`,
`<sb-input-otp>` and `<sb-textarea>` use it when their host `name` changes.
