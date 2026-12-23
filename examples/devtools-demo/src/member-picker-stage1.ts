// Stage 1 of the "one spectrum" tutorial: the filterable member picker authored with `defineView`
// and nothing else (one file, one call, internal state). No controller, no custom-element class, no
// `mount*` function. `query` is the only piece of state; the template reads it and re-filters
// `MEMBERS` on every keystroke via the shared, pure `filterMembers` helper.
//
// See `member-picker-stage2.ts` for the only diff this component takes to host a real
// `RovingTabindexController` (attaching a controller changes nothing here: same `state` shape, same
// template body, same event wiring), and `member-picker-stage3.ts` for the eject.
import { defineView, html, signal } from '@statebloom/view';
import { filterMembers, MEMBERS } from './member-data';

export const MEMBER_PICKER_STAGE1_TAG = 'sb-member-picker-stage1';

// Numbers the pickers, so each one's list can point at its own visible name.
let pickerCount = 0;

export function defineMemberPickerStage1(
  tag: `${string}-${string}` = MEMBER_PICKER_STAGE1_TAG
): CustomElementConstructor {
  // `defineView` builds a new class on every call. Without this guard, calling this factory twice
  // (e.g. once per test) would mint two distinct constructors for the same tag and trip
  // `defineElement`'s collision default (which throws in dev/test). Checking first makes repeat
  // calls a true no-op instead of relying on the collision path to discard the second.
  const existing = customElements.get(tag);
  if (existing) return existing;
  return defineView({
    tag,
    state: () => ({
      query: signal(''),
      membersId: `${MEMBER_PICKER_STAGE1_TAG}-members-${++pickerCount}`,
    }),
    template: ({ query, membersId }) => {
      const filtered = filterMembers(MEMBERS, query());
      return html`
        <div data-testid="member-picker">
          <label>
            Filter members
            <input
              data-testid="member-picker-input"
              type="text"
              .value=${query()}
              @input=${(event: Event) => query.set((event.target as HTMLInputElement).value)}
            />
          </label>
          <p id=${membersId}>Members</p>
          <ul aria-labelledby=${membersId} data-testid="member-picker-list">
            ${filtered.map(
              (member) => html`<li data-testid="member-picker-option">${member.name}</li>`
            )}
          </ul>
        </div>
      `;
    },
  });
}
