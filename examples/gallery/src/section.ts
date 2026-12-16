// The shape of one gallery section. Each file in src/sections/ exports one `section` of this type;
// README.md ("Adding a section") is the guide.
import type { TemplateResult } from '@statebloom/view/view';

export type GalleryGroup =
  | 'Actions'
  | 'Forms'
  | 'Selection'
  | 'Overlays'
  | 'Navigation'
  | 'Data display'
  | 'Feedback'
  | 'Layout';

export interface GallerySection {
  readonly group: GalleryGroup;
  /** kebab-case, unique, equal to the file name and the `@statebloom/ui` module name: 'button', 'radio-card'. */
  readonly id: string;
  /** Import specifier a reader copies: '@statebloom/ui/button'. */
  readonly module: string;
  /** Called once. Returns the demo; it may close over signals for interactive state. */
  render(): TemplateResult;
  /** One sentence saying what the primitive is. */
  readonly summary: string;
  readonly title: string;
}
