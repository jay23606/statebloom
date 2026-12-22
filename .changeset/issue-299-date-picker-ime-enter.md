---
'@statebloom/ui': patch
---

The date picker's typed entry ignores the Enter that confirms an IME candidate, in single and range mode.
It used to commit the half-composed text, which could submit the form or show a format error. The next
Enter commits as before (#299).
