import { apiEnum, ApiEnumMap, ApiEnumValue } from '../http/api-enum';
import { UserRef } from './ticket.models';

/** Task statuses — mirror of the backend `ProjectTaskStatus` enum, in board column order. */
export const TASK_STATUSES = apiEnum(
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'BLOCKED',
  'DONE',
  'CANCELLED',
);
export type TaskStatus = ApiEnumValue<typeof TASK_STATUSES>;

export interface TaskStatusMeta {
  label: string;
  /** Badge modifier class (styles.scss). */
  badge: string;
  /** Accent color (radial menu button), matching the badge. */
  color: string;
  /** Font Awesome icon. */
  icon: string;
}

export const TASK_STATUS_META: ApiEnumMap<TaskStatus, TaskStatusMeta> = {
  TODO: { label: 'To do', badge: 'badge--new', color: '#bc002d', icon: 'far fa-circle' },
  IN_PROGRESS: {
    label: 'In progress',
    badge: 'badge--ongoing',
    color: '#0b62c4',
    icon: 'fas fa-person-running',
  },
  IN_REVIEW: {
    label: 'In review',
    badge: 'badge--hold',
    color: '#6b4fa0',
    icon: 'fas fa-magnifying-glass',
  },
  BLOCKED: { label: 'Blocked', badge: 'badge--waiting', color: '#c47a0b', icon: 'fas fa-ban' },
  DONE: { label: 'Done', badge: 'badge--done', color: '#1f7a3d', icon: 'fas fa-check' },
  CANCELLED: {
    label: 'Cancelled',
    badge: 'badge--cancelled',
    color: '#6f6f6f',
    icon: 'fas fa-xmark',
  },
};

/** Mirror of `TaskCategoryRefDto`. */
export interface TaskCategoryRef {
  id: number;
  name: string;
}

/** Mirror of `TaskCategoryDto`. */
export interface TaskCategory extends TaskCategoryRef {
  taskCount: number;
}

/** Mirror of `TaskTicketDto`. */
export interface TaskTicket {
  number: string;
  title: string;
}

/** Mirror of `TicketLinkedTaskDto`: the task of a ticket, as shown on the ticket. */
export interface TicketLinkedTask {
  projectCode: string;
  projectName: string;
  code: string;
  title: string;
  status: TaskStatus;
}

/** Mirror of `TicketTaskProjectDto`: a project where a task can be created for a ticket. */
export interface TicketTaskProject {
  code: string;
  name: string;
  /** Customer of the project (`null` = none). */
  customerName: string | null;
}

/**
 * Mirror of `TicketTaskLinkDto`: `task` when the user sees it; `hasTask` even when they do not
 * (no other task can be created); `projects` = where one can be created.
 */
export interface TicketTaskLink {
  task: TicketLinkedTask | null;
  hasTask: boolean;
  projects: TicketTaskProject[];
}

/** Mirror of `TaskRefDto`. */
export interface TaskRef {
  code: string;
  title: string;
}

/**
 * Mirror of `TaskListItemDto`: a task of the flat list (the tree is built from `parentId` /
 * `position`). `bookedMinutes` = own time, `rolledUpBookedMinutes` = own + descendants.
 */
export interface TaskListItem {
  id: number;
  code: string;
  parentId: number | null;
  /** Folder of a root task (`null` = no folder; always `null` for a subtask). */
  folderId: number | null;
  position: number;
  title: string;
  status: TaskStatus;
  category: TaskCategoryRef;
  responsibles: UserRef[];
  estimatedMinutes: number | null;
  bookedMinutes: number;
  rolledUpBookedMinutes: number;
  childCount: number;
  commentCount: number;
  updatedAt: string | null;
}

/** Mirror of `TaskDetailsDto`. */
export interface TaskDetails extends TaskListItem {
  description: string | null;
  descendantCount: number;
  /** Own estimate minus the children's estimates (`null` without estimate). */
  remainingBudgetMinutes: number | null;
  parent: TaskRef | null;
  /** Root task first, down to the parent. */
  ancestors: TaskRef[];
  /** Ticket the task was created for, when the user sees it. */
  ticket: TaskTicket | null;
  createdBy: UserRef;
  createdAt: string;
  /** The signed-in user may book time. */
  isResponsible: boolean;
}

export interface CreateTaskRequest {
  title: string;
  description: string | null;
  parentCode: string | null;
  categoryId: number;
  estimatedMinutes: number | null;
  responsibleIds: number[];
  status: TaskStatus;
  /** Folder of a root task (ignored for a subtask). Always send it on update: `null` = no folder. */
  folderId: number | null;
  /** Ticket a new root task is created for (one task per ticket). */
  ticketNumber?: string | null;
}

export type UpdateTaskRequest = Omit<CreateTaskRequest, 'parentCode'>;

/** Mirror of `TaskFolderDto`: `taskCount` = root tasks filed directly in the folder. */
export interface TaskFolder {
  id: number;
  parentId: number | null;
  position: number;
  name: string;
  taskCount: number;
}

/** Node of the folder tree built client-side. */
export interface TaskFolderNode {
  folder: TaskFolder;
  depth: number;
  children: TaskFolderNode[];
}

/** Builds the folder tree (siblings by position) from the flat list. */
export function buildFolderTree(folders: readonly TaskFolder[]): TaskFolderNode[] {
  const ids = new Set(folders.map((f) => f.id));
  const byParent = new Map<number | null, TaskFolder[]>();
  for (const folder of folders) {
    const key = folder.parentId !== null && ids.has(folder.parentId) ? folder.parentId : null;
    byParent.set(key, [...(byParent.get(key) ?? []), folder]);
  }
  const build = (parentId: number | null, depth: number): TaskFolderNode[] =>
    (byParent.get(parentId) ?? [])
      .sort((a, b) => a.position - b.position || a.id - b.id)
      .map((folder) => ({ folder, depth, children: build(folder.id, depth + 1) }));
  return build(null, 0);
}

/** "Parent / Child" path of a folder, for pickers and filters. */
export function folderPath(folder: TaskFolder, folders: readonly TaskFolder[]): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const names = [folder.name];
  let parentId = folder.parentId;
  while (parentId !== null && names.length <= folders.length) {
    const parent = byId.get(parentId);
    if (!parent) break;
    names.unshift(parent.name);
    parentId = parent.parentId;
  }
  return names.join(' / ');
}

/** Mirror of `TaskProgressDto`. */
export interface TaskProgress {
  estimatedMinutes: number | null;
  bookedMinutes: number;
  rolledUpBookedMinutes: number;
  overBudget: boolean;
}

/** Mirror of `TimeEntryDto`; `workDate` = `yyyy-MM-dd`. */
export interface TimeEntry {
  id: number;
  user: UserRef;
  workDate: string;
  minutes: number;
  comment: string | null;
  createdAt: string;
  isMine: boolean;
}

export interface TimeEntryRequest {
  workDate: string;
  minutes: number;
  comment: string | null;
}

/** Mirror of `TimeBookingResultDto`. */
export interface TimeBookingResult {
  entry: TimeEntry;
  progress: TaskProgress;
}

/** Mirror of `TaskCommentDto`; `content` is `null` once deleted. */
export interface TaskComment {
  id: number;
  author: UserRef;
  content: string | null;
  createdAt: string;
  editedAt: string | null;
  isDeleted: boolean;
  isMine: boolean;
}

/** Mirror of `TaskFileDto`. */
export interface TaskFile {
  id: number;
  fileName: string;
  contentType: string;
  size: number;
  uploadedBy: UserRef;
  uploadedAt: string;
  isMine: boolean;
}

export const TASK_ACTIVITY_TYPES = apiEnum(
  'CREATED',
  'STATUS_CHANGED',
  'CATEGORY_CHANGED',
  'ESTIMATE_CHANGED',
  'RESPONSIBLE_ADDED',
  'RESPONSIBLE_REMOVED',
  'MOVED',
  'FILE_UPLOADED',
  'FILE_DELETED',
);
export type TaskActivityType = ApiEnumValue<typeof TASK_ACTIVITY_TYPES>;

/** Mirror of `TaskActivityDto`: only the fields relevant to `type` are set. */
export interface TaskActivity {
  id: number;
  type: TaskActivityType;
  actor: UserRef;
  createdAt: string;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus | null;
  fromCategory: string | null;
  toCategory: string | null;
  fromMinutes: number | null;
  toMinutes: number | null;
  user: UserRef | null;
  fromParent: TaskRef | null;
  toParent: TaskRef | null;
  fileName: string | null;
}

/** Bounds of an estimate (minutes), as checked by the API. */
export const MAX_ESTIMATE_MINUTES = 1_000_000;

/** Bounds of one time entry (minutes). */
export const MAX_ENTRY_MINUTES = 1440;

/** `90` → `1h 30m`, `120` → `2h`, `45` → `45m` (no days: a "day" is ambiguous). */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Parses a typed duration to minutes: `90`, `1h30`, `1h 30m`, `2h`, `45m`, `1.5h`.
 * Returns `null` when blank, `NaN` when unreadable.
 */
export function parseDuration(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(',', '.');
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  const match = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m?)?$/.exec(text);
  if (!match || (match[1] === undefined && match[2] === undefined)) return NaN;
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = match[2] ? Number(match[2]) : 0;
  return Math.round(hours * 60 + minutes);
}

/** Node of the task tree built client-side from the flat list. */
export interface TaskNode {
  task: TaskListItem;
  depth: number;
  children: TaskNode[];
}

/** Builds the tree (siblings by position) from the flat list. */
export function buildTaskTree(tasks: readonly TaskListItem[]): TaskNode[] {
  const byParent = new Map<number | null, TaskListItem[]>();
  const ids = new Set(tasks.map((t) => t.id));
  for (const task of tasks) {
    // A parent missing from the list (should not happen) makes the task a root.
    const key = task.parentId !== null && ids.has(task.parentId) ? task.parentId : null;
    const siblings = byParent.get(key) ?? [];
    siblings.push(task);
    byParent.set(key, siblings);
  }
  const build = (parentId: number | null, depth: number): TaskNode[] =>
    (byParent.get(parentId) ?? [])
      .sort((a, b) => a.position - b.position || a.id - b.id)
      .map((task) => ({ task, depth, children: build(task.id, depth + 1) }));
  return build(null, 0);
}
