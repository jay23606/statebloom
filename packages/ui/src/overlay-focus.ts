// The focus options `dialog()`, `alertDialog()` and `drawer()` hand to `OverlayElement`. Internal: not
// re-exported from the package barrel.
import type { OverlayConfiguration } from '@statebloom/view/overlays';
import type { DialogOptions } from './dialog.js';

/**
 * `initialFocus` is an element, used as is, or an `id`: a footer action is rendered by the primitive,
 * so the caller holds no reference to it, and the id is looked up in the rendered `content`. Absent
 * options, and an id that matches nothing, stay absent so the overlay's own order applies.
 */
export function overlayFocusConfiguration(
  options: Pick<DialogOptions, 'fallbackFocus' | 'initialFocus'>,
  content: HTMLElement
): Pick<OverlayConfiguration, 'fallbackFocus' | 'initialFocus'> {
  const { fallbackFocus, initialFocus: requested } = options;
  const initialFocus =
    typeof requested === 'string'
      ? Array.from(content.querySelectorAll<HTMLElement>('[id]')).find(
          (element) => element.id === requested
        )
      : requested;
  return {
    ...(fallbackFocus === undefined ? {} : { fallbackFocus }),
    ...(initialFocus === undefined ? {} : { initialFocus }),
  };
}
