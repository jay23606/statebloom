---
'@statebloom/core': minor
---

**Breaking:** the `ParseError` that `ZodParser` (and so `zodParser` and `envParser`) returns now has a fixed `message` built from the first Zod issue's code and, where Zod reports one from the schema, its expected type or format: `validation failed: invalid_type, expected number`, `validation failed: unrecognized_keys`. The message used to be `<path>: <Zod issue text>`, which quotes input keys that can be user data (an unrecognized key, a record key), and `summarizeError` passed it on to traces and inspection snapshots. The full `ZodError` is now the error's `cause`, and `path` still holds the first issue's path. Migration: code that showed or parsed `error.message` reads the issue text and every issue's path from `error.cause` (a `ZodError`) instead. `unwrapOrThrow` now also sets its `Error`'s `cause` from the `ParseError`'s, so a route handler that throws it can read the issues there (#111).
