// The autofill tokens that mark a field's value as a secret (a password or a one-time code). A form
// control carrying one never offers its value to the browser as restorable form state
// (`FormAssociatedElement.restorableState`) and ignores a restored one, the same exclusion browsers
// apply to a native `<input type="password">`. Shared by `input.ts` and
// `forms/declarative-form-element.ts`; not part of the package's public exports.

/** Whether `autocomplete` is `current-password`, `new-password` or `one-time-code`. */
export function isSecretAutocomplete(autocomplete: string | undefined): boolean {
  return (
    autocomplete === 'current-password' ||
    autocomplete === 'new-password' ||
    autocomplete === 'one-time-code'
  );
}
