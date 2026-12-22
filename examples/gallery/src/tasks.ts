// The rows of the virtual list and table demos: a few hundred generated, neutral task records, so
// the list has more rows than fit and scrolls.
export type TaskStatus = 'Done' | 'In review' | 'Open';

export interface Task {
  readonly id: string;
  readonly owner: string;
  readonly status: TaskStatus;
  readonly title: string;
}

export const TASK_STATUSES: ReadonlyArray<{ label: TaskStatus; value: TaskStatus }> = [
  { label: 'Open', value: 'Open' },
  { label: 'In review', value: 'In review' },
  { label: 'Done', value: 'Done' },
];

const VERBS = ['Draft', 'Review', 'Publish', 'Archive', 'Update', 'Check'];
const NOUNS = ['report', 'invoice', 'roadmap', 'schedule', 'newsletter', 'budget', 'handbook'];
const OWNERS = ['Maya Okafor', 'Daniel Reyes', 'Priya Nair', 'Tom Lindqvist', 'Sara Haddad'];

/** `count` tasks with stable ids (`task-1`…): the same list on every load. */
export function makeTasks(count: number): Task[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `task-${index + 1}`,
    owner: OWNERS[index % OWNERS.length] ?? 'Maya Okafor',
    status: TASK_STATUSES[index % TASK_STATUSES.length]?.value ?? 'Open',
    title: `${VERBS[index % VERBS.length]} ${NOUNS[(index * 3) % NOUNS.length]} ${index + 1}`,
  }));
}
