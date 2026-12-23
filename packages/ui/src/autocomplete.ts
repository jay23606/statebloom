// The `autocomplete` attribute's values, per the WHATWG HTML autofill grammar
// (https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill). One type for
// every control that takes the attribute, so identifying the purpose of a field about the user
// (WCAG 2.2 SC 1.3.5) never depends on which control renders it.

/** Field names that may carry a `home`/`work`/`mobile`/`fax`/`pager` contact qualifier. */
type ContactField =
  | 'email'
  | 'impp'
  | 'tel'
  | 'tel-area-code'
  | 'tel-country-code'
  | 'tel-extension'
  | 'tel-local'
  | 'tel-local-prefix'
  | 'tel-local-suffix'
  | 'tel-national';

type PlainField =
  | 'additional-name'
  | 'address-level1'
  | 'address-level2'
  | 'address-level3'
  | 'address-level4'
  | 'address-line1'
  | 'address-line2'
  | 'address-line3'
  | 'bday'
  | 'bday-day'
  | 'bday-month'
  | 'bday-year'
  | 'cc-additional-name'
  | 'cc-csc'
  | 'cc-exp'
  | 'cc-exp-month'
  | 'cc-exp-year'
  | 'cc-family-name'
  | 'cc-given-name'
  | 'cc-name'
  | 'cc-number'
  | 'cc-type'
  | 'country'
  | 'country-name'
  | 'current-password'
  | 'family-name'
  | 'given-name'
  | 'honorific-prefix'
  | 'honorific-suffix'
  | 'language'
  | 'name'
  | 'new-password'
  | 'nickname'
  | 'one-time-code'
  | 'organization'
  | 'organization-title'
  | 'photo'
  | 'postal-code'
  | 'sex'
  | 'street-address'
  | 'transaction-amount'
  | 'transaction-currency'
  | 'url'
  | 'username';

type Webauthn = '' | ' webauthn';

type AutofillDetail = `${'' | 'billing ' | 'shipping '}${
  | PlainField
  | `${'' | 'fax ' | 'home ' | 'mobile ' | 'pager ' | 'work '}${ContactField}`}${Webauthn}`;

/**
 * A value of the native `autocomplete` attribute: `on`, `off`, or an autofill detail such as
 * `bday`, `tel-national`, `shipping address-line1`, `work email` or `current-password webauthn`,
 * optionally in a named `section-*` group (`section-gift shipping postal-code`). A closed type, so
 * a misspelled token fails to compile: a browser fills a wrong token with the wrong value.
 */
export type AutocompleteToken =
  | 'off'
  | 'on'
  | AutofillDetail
  // The scope and qualifier of a section form fall into `string`: spelling them out as well makes
  // the union too large for TypeScript (TS2590) as soon as a caller writes `token ?? 'off'`.
  | `section-${string} ${ContactField | PlainField}${Webauthn}`;
