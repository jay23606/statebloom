---
'@statebloom/testing': patch
---

`statebloom-verify` now runs on Windows when the project path contains a space or a cmd.exe
metacharacter such as `&`, `%` or `^`. It starts each tool from the `bin` entry of the tool's own
package with Node, or runs `@ast-grep/cli`'s native binary directly, instead of going through the
`node_modules/.bin` `.cmd` shims and `cmd.exe`, so the project path reaches each tool as one
argument on every platform.
