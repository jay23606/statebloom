// The `name` that `date-picker` and `slider` submit under. Both hand the platform their value through
// `ElementInternals`, so the host element is their only submitter. A non-empty `name` attribute the
// consumer put on the host wins; otherwise `configuration.name` is reflected onto the host as its
// `name`. An empty `name=""` submits nothing on the platform, so it counts as no host name, the rule
// `input` and `textarea` follow too.
//
// Imports nothing; ships no human text.

/**
 * Tracks whether the host's `name` attribute is the consumer's or this element's reflection of
 * `configuration.name`. The element observes `name` and reports every change through
 * {@link HostFormName.attributeChanged}: a change this object did not make is the consumer's, and that
 * `name` stays authoritative until the consumer changes it again.
 */
export class HostFormName {
  readonly #host: HTMLElement;
  /** The host's `name` attribute is a reflection this object wrote. */
  #reflected = false;
  /** True while this object writes the attribute, so the change it causes is not the consumer's. */
  #writing = false;

  public constructor(host: HTMLElement) {
    this.#host = host;
  }

  /** Call from `attributeChangedCallback` for `name`. Returns `true` when the consumer made the
   * change, so the element re-derives its form value. */
  public attributeChanged(): boolean {
    if (this.#writing) return false;
    this.#reflected = false;
    return true;
  }

  /** The name the host's entries carry, or `''` for none. `configured` (the configuration's `name`)
   * is reflected onto the host when the consumer gave the host no non-empty `name`. */
  public resolve(configured: string | undefined): string {
    const current = this.#host.getAttribute('name');
    if (!this.#reflected && current !== null && current !== '') return current;
    const name = configured ?? '';
    if (name === '') {
      if (this.#reflected) this.#write(null);
      this.#reflected = false;
      return '';
    }
    if (current !== name) this.#write(name);
    this.#reflected = true;
    return name;
  }

  #write(name: string | null): void {
    // `setAttribute`/`removeAttribute` run the host's `attributeChangedCallback` before returning.
    this.#writing = true;
    if (name === null) this.#host.removeAttribute('name');
    else this.#host.setAttribute('name', name);
    this.#writing = false;
  }
}
