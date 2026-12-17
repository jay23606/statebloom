---
'create-statebloom': patch
---

`create-statebloom` now reads its command line. `--help` / `-h` print the usage and `--version` / `-v` print the version, both exiting 0. Any other `-`-prefixed argument, or a second directory, prints the usage and exits 1 instead of scaffolding into a directory named `--help`; `--` ends option parsing for a directory whose name starts with `-`. With no directory argument and no terminal on stdin (CI, `</dev/null`), it prints the usage and exits 1 instead of waiting at a prompt and exiting 0 having scaffolded nothing. The printed `cd` line is quoted when the path contains whitespace (#71).
