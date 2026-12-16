// Section discovery and order. Every module in ./sections/ is a section: adding a file adds it to
// the page, with no list to edit.
import type { GalleryGroup, GallerySection } from './section.js';

// A record keyed by the union, so the compiler rejects a group missing here or one not in the
// union. Key order is page order.
const GROUP_ORDER: Readonly<Record<GalleryGroup, true>> = {
  Actions: true,
  Forms: true,
  Selection: true,
  Overlays: true,
  Navigation: true,
  'Data display': true,
  Feedback: true,
  Layout: true,
};

/** Every group, in page order (the order of the `GalleryGroup` union). */
export const GALLERY_GROUPS = Object.keys(GROUP_ORDER) as readonly GalleryGroup[];

/** The sections in page order: by group, then by title. */
export function orderSections(sections: Iterable<GallerySection>): GallerySection[] {
  return [...sections].toSorted(
    (a, b) =>
      GALLERY_GROUPS.indexOf(a.group) - GALLERY_GROUPS.indexOf(b.group) ||
      a.title.localeCompare(b.title, 'en')
  );
}

/** Every section module, keyed by its path (`./sections/button.ts`). */
export const sectionModules = import.meta.glob<{ section: GallerySection }>('./sections/*.ts', {
  eager: true,
});
