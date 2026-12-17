import { defineTabs, type TabsConfiguration } from '@statebloom/ui/tabs';
import { effect, html, signal, type TemplateResult } from '@statebloom/view/view';
import { live } from '../live.js';
import type { GallerySection } from '../section.js';

// `<sb-tabs>` renders only the tab strip and ships no appearance. These are utility classes that
// the package's own modules already emit, keyed off `data-selected`.
const TAB_LIST_CLASS =
  'inline-flex flex-wrap gap-1 rounded-[var(--radius-md)] border border-border bg-surface-muted p-1';
const TAB_CLASS =
  'inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-transparent px-3 py-1.5 text-sm text-app-fg hover:bg-accent-soft hover:text-accent-soft-text focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus-ring data-[selected]:bg-[color:var(--accent-strong)] data-[selected]:text-[color:var(--accent-contrast)] data-[selected]:font-medium';

interface Panel {
  readonly body: string;
  readonly disabled?: boolean;
  readonly label: string;
  readonly value: string;
}

const PANELS: ReadonlyArray<Panel> = [
  { value: 'overview', label: 'Overview', body: 'Twelve open tasks, three due this week.' },
  {
    value: 'activity',
    label: 'Activity',
    body: 'Ada Lovelace commented on "Release notes" an hour ago.',
  },
  { value: 'members', label: 'Members', body: 'Eight people have access to this project.' },
  {
    value: 'billing',
    label: 'Billing',
    body: 'Billing is managed by an administrator.',
    disabled: true,
  },
];

/** A tab strip and its panels. The panels are the caller's: `aria-controls` points at them. */
function tabset(
  prefix: string,
  label: string,
  orientation: 'horizontal' | 'vertical'
): TemplateResult {
  defineTabs(); // registers <sb-tabs>
  const selected = signal('overview');
  const tabId = (value: string): string => `${prefix}-tab-${value}`;
  const panelId = (value: string): string => `${prefix}-panel-${value}`;
  const element = document.createElement('sb-tabs');
  effect(() => {
    const configuration: TabsConfiguration = {
      ariaLabel: label,
      class: TAB_LIST_CLASS,
      onChange: (value) => selected.set(value),
      orientation,
      selected: selected(),
      tabClass: TAB_CLASS,
      tabs: PANELS.map((panel) => ({
        content: panel.label,
        id: tabId(panel.value),
        value: panel.value,
        ...(panel.disabled ? { disabled: true } : { ariaControls: panelId(panel.value) }),
      })),
    };
    element.configuration = configuration;
  });
  const panels = live(
    () =>
      html`${PANELS.filter((panel) => !panel.disabled).map(
        (panel) =>
          html`<div
            id=${panelId(panel.value)}
            role="tabpanel"
            aria-labelledby=${tabId(panel.value)}
            tabindex="0"
            ?hidden=${selected() !== panel.value}
          >
            <p>${panel.body}</p>
          </div>`
      )}`
  );
  return html`<div class="gallery-stack">${element}${panels}</div>`;
}

export const section: GallerySection = {
  id: 'tabs',
  title: 'Tabs',
  group: 'Navigation',
  module: '@statebloom/ui/tabs',
  summary:
    'A tab strip with roving focus and automatic activation. The strip has no built-in look and the caller renders the panels.',
  render: () =>
    html`<div class="gallery-stack">
      <div class="gallery-stack">
        <h3 class="gallery-label">Horizontal, with a disabled tab</h3>
        ${tabset('tabs-h', 'Project sections', 'horizontal')}
      </div>
      <div class="gallery-stack">
        <h3 class="gallery-label">Vertical (Up and Down arrows)</h3>
        ${tabset('tabs-v', 'Project sections, vertical', 'vertical')}
      </div>
    </div>`,
};
