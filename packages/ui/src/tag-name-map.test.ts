/** @vitest-environment jsdom */
// The default-prefix tags of this package resolve on `HTMLElementTagNameMap`. The type
// assertions are enforced by `tsc` (this package's tsconfig covers its test files); the runtime half
// proves `createElement` returns an upgraded instance of the class the map names.
import './test-setup.js';
import { describe, expect, it } from 'vitest';
import type { AvatarElement } from './avatar.js';
import { CheckboxElement, defineCheckbox } from './checkbox.js';
import type { DatePickerElement } from './date-picker.js';
import type { DeclarativeFormElement } from './forms/declarative-form-element.js';
import type { InputOtpElement } from './input-otp.js';
import type { InputElement } from './input.js';
import type { SliderElement } from './slider.js';
import type { SwitchElement } from './switch.js';
import type { TabsElement } from './tabs.js';
import type { TextareaElement } from './textarea.js';

type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

describe('HTMLElementTagNameMap', () => {
  it('every default-prefix tag resolves to its element class', () => {
    const checks: readonly boolean[] = [
      true satisfies Equals<HTMLElementTagNameMap['sb-avatar'], AvatarElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-checkbox'], CheckboxElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-date-picker'], DatePickerElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-declarative-form'], DeclarativeFormElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-input'], InputElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-input-otp'], InputOtpElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-slider'], SliderElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-switch'], SwitchElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-tabs'], TabsElement>,
      true satisfies Equals<HTMLElementTagNameMap['sb-textarea'], TextareaElement>,
    ];
    expect(checks).not.toContain(false);
  });

  it('createElement on a mapped tag is typed as the element, with no cast', () => {
    defineCheckbox();
    const el: CheckboxElement = document.createElement('sb-checkbox');
    expect(el).toBeInstanceOf(CheckboxElement);
  });
});
