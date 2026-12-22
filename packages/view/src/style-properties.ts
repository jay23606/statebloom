// The `styleProperties` directive, apart from `template-directives.ts` so a module that needs only
// inline styles (the virtual list) does not load lit-html's `repeat` and `ref` directives, which a
// bundler cannot drop: their modules call `directive()` at the top level.
import { noChange, type ElementPart } from 'lit-html';
import { Directive, directive, PartType, type PartInfo } from 'lit-html/directive.js';

/** The map `styleProperties` applies: CSS property names as `setProperty` takes them (kebab-case,
 * such as `inset-inline-start`, or a `--custom-property`), each to a value, or `undefined` to clear
 * it. */
export type StyleProperties = Readonly<Record<string, string | undefined>>;

class StylePropertiesDirective extends Directive {
  /** Each property this binding set, with the value it set. Only these are ever cleared. */
  readonly #applied = new Map<string, string>();

  constructor(partInfo: PartInfo) {
    super(partInfo);
    if (partInfo.type !== PartType.ELEMENT) {
      throw new Error(
        '[SB207] `styleProperties` must be bound in element position: ' +
          '<div ${styleProperties({ … })}>. See: https://docs.statebloom.dev/diagnostics/#style-properties-position.'
      );
    }
  }

  render(_properties: StyleProperties): typeof noChange {
    return noChange;
  }

  override update(part: ElementPart, [properties]: [StyleProperties]): typeof noChange {
    const { style } = part.element as Element & ElementCSSInlineStyle;
    for (const name of this.#applied.keys()) {
      if (properties[name] === undefined) {
        style.removeProperty(name);
        this.#applied.delete(name);
      }
    }
    for (const [name, value] of Object.entries(properties)) {
      if (value === undefined || this.#applied.get(name) === value) continue;
      style.setProperty(name, value);
      this.#applied.set(name, value);
    }
    return noChange;
  }
}

/**
 * Set inline style properties on the element it is bound to, through the CSSOM
 * (`element.style.setProperty`), so the styles survive a strict `Content-Security-Policy:
 * style-src 'self'`. That policy blocks a `style` attribute, whether it is static markup or a
 * binding (`style=${…}` commits with `setAttribute('style', …)`), but not a CSSOM write.
 *
 * ```ts
 * html`<div class="absolute" ${styleProperties({ 'inset-inline-start': `${percent}%` })}></div>`
 * ```
 *
 * - Element position only; binding it to an attribute or child position throws.
 * - The properties are set while lit-html commits the template, before the browser paints the new
 *   element, so there is no unstyled first frame.
 * - A property whose value becomes `undefined`, or that is left out of a later map, is removed.
 *   Properties the directive never set (another script's, the author's) are left alone.
 * - An unchanged value is not written again.
 *
 * lit-html's `styleMap` is not curated for this: its first commit returns a string that lit-html
 * writes with `setAttribute('style', …)`, the write a strict CSP blocks.
 */
export const styleProperties = directive(StylePropertiesDirective);
