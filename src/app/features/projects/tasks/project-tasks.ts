import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { ClipboardService } from '../../../core/clipboard/clipboard.service';
import { NotificationService } from '../../../core/notifications/notification.service';
import {
  buildFolderTree,
  buildTaskTree,
  folderPath,
  formatDuration,
  TASK_STATUS_META,
  TASK_STATUSES,
  TaskDetails,
  TaskFolder,
  TaskFolderNode,
  TaskListItem,
  TaskNode,
  TaskStatus,
} from '../../../core/services/task.models';
import { TaskService } from '../../../core/services/task.service';
import { TenantService } from '../../../core/tenancy/tenant.service';
import { FilterMenu, FilterOption, FilterPreset } from '../../../shared/filter-menu/filter-menu';
import { RadialMenuAction } from '../../../shared/radial-menu/radial-menu.models';
import { RadialMenuService } from '../../../shared/radial-menu/radial-menu.service';
import { SidePanelService } from '../../../shared/side-panel/side-panel.service';
import { TimeProgress } from '../../../shared/time-progress/time-progress';
import { FolderFormPanel } from './folder-form-panel/folder-form-panel';
import { MoveTarget, MoveToPanel } from './move-to-panel/move-to-panel';
import { TaskFormPanel } from './task-form-panel/task-form-panel';
import { TimeExportPanel } from './time-export-panel/time-export-panel';

type TaskView = 'LIST' | 'BOARD';

/** Where a dragged row lands relative to the row under the pointer. */
type DropPlacement = 'BEFORE' | 'INSIDE' | 'AFTER';

/**
 * One visible row of the list: a folder, the "No folder" header, or a task (`dimmed` = shown
 * only as the ancestor of a filter match).
 */
type ListRow =
  | { kind: 'FOLDER'; key: string; folder: TaskFolder; depth: number }
  | { kind: 'UNFILED'; key: string; depth: number }
  | { kind: 'TASK'; key: string; node: TaskNode; depth: number; dimmed: boolean };

/** What is being dragged. */
type DragItem = { kind: 'TASK'; code: string } | { kind: 'FOLDER'; id: number };

/** Totals of a folder's subtree (root tasks and their rolled-up time). */
interface FolderTotals {
  tasks: number;
  estimate: number | null;
  booked: number;
}

/** Color of destructive radial actions (same as the other pages). */
const DANGER = '#b00020';

const VIEW_KEY = 'torii.tasks.view';
const collapsedKey = (projectCode: string) => `torii.tasks.collapsed.${projectCode}`;

/** Collapsed tasks and folders, remembered per project. */
interface CollapsedState {
  tasks: ReadonlySet<number>;
  folders: ReadonlySet<number>;
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private mode…): the preference is simply not remembered.
  }
}

function readCollapsed(raw: string | null): CollapsedState {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) {
      return { tasks: new Set(parsed as number[]), folders: new Set() };
    }
    const value = parsed as { tasks?: number[]; folders?: number[] } | null;
    return { tasks: new Set(value?.tasks ?? []), folders: new Set(value?.folders ?? []) };
  } catch {
    return { tasks: new Set(), folders: new Set() };
  }
}

/**
 * Tasks tab of a project: a list organized in folders (nested, ordered) holding the task tree
 * (expand / collapse, drag-and-drop to reorder, nest or file), or a board by status (drag a card
 * to change its status), with the same client-side filters. Right-click a task, a folder or the
 * "No folder" header for its actions.
 */
@Component({
  selector: 'app-project-tasks',
  imports: [RouterLink, FilterMenu, TimeProgress],
  templateUrl: './project-tasks.html',
})
export class ProjectTasks {
  private readonly service = inject(TaskService);
  private readonly auth = inject(AuthService);
  private readonly clipboard = inject(ClipboardService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);
  private readonly router = inject(Router);
  protected readonly tenants = inject(TenantService);
  private readonly radial = inject(RadialMenuService);

  readonly projectCode = input.required<string>();

  protected readonly tasks = this.service.tasks(() => this.projectCode());
  protected readonly folders = this.service.folders(() => this.projectCode());
  protected readonly categories = this.service.categories(() => this.projectCode());
  protected readonly members = this.service.members(() => this.projectCode());

  protected readonly statuses = TASK_STATUSES;
  protected readonly statusMeta = TASK_STATUS_META;

  protected readonly view = signal<TaskView>(readStorage(VIEW_KEY) === 'BOARD' ? 'BOARD' : 'LIST');

  protected readonly collapsed = signal<CollapsedState>({ tasks: new Set(), folders: new Set() });

  constructor() {
    effect(() => writeStorage(VIEW_KEY, this.view()));
    effect(() => this.collapsed.set(readCollapsed(readStorage(collapsedKey(this.projectCode())))));
  }

  /** Reloads the tasks and the folders (task counts / positions may have changed). */
  private reload(): void {
    this.tasks.reload();
    this.folders.reload();
  }

  // ----- Filters (client-side) -----

  protected readonly search = signal('');
  protected readonly selectedStatuses = signal<ReadonlySet<string>>(new Set(TASK_STATUSES));
  protected readonly selectedCategories = signal<ReadonlySet<string> | null>(null);
  protected readonly selectedResponsibles = signal<ReadonlySet<string> | null>(null);
  protected readonly selectedFolders = signal<ReadonlySet<string> | null>(null);
  /** Board only: hide parent tasks. */
  protected readonly leavesOnly = signal(false);

  protected readonly statusOptions: FilterOption[] = TASK_STATUSES.map((s) => ({
    value: s,
    label: TASK_STATUS_META[s].label,
    className: TASK_STATUS_META[s].badge,
  }));
  protected readonly categoryOptions = computed<FilterOption[]>(() =>
    this.categories.value().map((c) => ({ value: String(c.id), label: c.name })),
  );
  protected readonly responsibleOptions = computed<FilterOption[]>(() => [
    { value: 'NONE', label: 'Unassigned', icon: 'fas fa-user-slash' },
    ...this.members.value().map((u) => ({ value: String(u.id), label: u.displayName })),
  ]);
  protected readonly responsiblePresets = computed<FilterPreset[]>(() => {
    const me = this.auth.user()?.id;
    return me === undefined ? [] : [{ label: 'Mine', values: [String(me)] }];
  });
  protected readonly folderOptions = computed<FilterOption[]>(() => {
    const folders = this.folders.value();
    return [
      { value: 'NONE', label: 'No folder', icon: 'fas fa-inbox' },
      ...this.folderRowsInOrder().map((node) => ({
        value: String(node.folder.id),
        label: folderPath(node.folder, folders),
        icon: 'fas fa-folder',
      })),
    ];
  });

  /** `null` selection = every option (the option lists load asynchronously). */
  protected readonly effectiveCategories = computed(
    () => this.selectedCategories() ?? new Set(this.categoryOptions().map((o) => o.value)),
  );
  protected readonly effectiveResponsibles = computed(
    () => this.selectedResponsibles() ?? new Set(this.responsibleOptions().map((o) => o.value)),
  );
  protected readonly effectiveFolders = computed(
    () => this.selectedFolders() ?? new Set(this.folderOptions().map((o) => o.value)),
  );

  protected readonly isFiltered = computed(
    () =>
      this.search().trim() !== '' ||
      this.selectedStatuses().size !== TASK_STATUSES.length ||
      this.selectedCategories() !== null ||
      this.selectedResponsibles() !== null ||
      this.selectedFolders() !== null,
  );

  protected resetFilters(): void {
    this.search.set('');
    this.selectedStatuses.set(new Set(TASK_STATUSES));
    this.selectedCategories.set(null);
    this.selectedResponsibles.set(null);
    this.selectedFolders.set(null);
  }

  private matches(task: TaskListItem): boolean {
    const search = this.search().trim().toLowerCase();
    if (
      search &&
      !task.code.toLowerCase().includes(search) &&
      !task.title.toLowerCase().includes(search)
    ) {
      return false;
    }
    if (!this.selectedStatuses().has(task.status)) return false;
    if (!this.effectiveCategories().has(String(task.category.id))) return false;
    if (this.selectedResponsibles() !== null) {
      const responsibles = this.effectiveResponsibles();
      const ok = task.responsibles.length
        ? task.responsibles.some((u) => responsibles.has(String(u.id)))
        : responsibles.has('NONE');
      if (!ok) return false;
    }
    if (this.selectedFolders() !== null) {
      const folderId = this.folderOf(task);
      if (!this.effectiveFolders().has(folderId === null ? 'NONE' : String(folderId))) return false;
    }
    return true;
  }

  // ----- Tree -----

  protected readonly tree = computed(() => buildTaskTree(this.tasks.value()));
  protected readonly folderTree = computed(() => buildFolderTree(this.folders.value()));

  private readonly byId = computed(() => new Map(this.tasks.value().map((t) => [t.id, t])));
  private readonly folderById = computed(() => new Map(this.folders.value().map((f) => [f.id, f])));

  /** Folders in tree order (depth-first). */
  private readonly folderRowsInOrder = computed(() => {
    const rows: TaskFolderNode[] = [];
    const walk = (nodes: TaskFolderNode[]) =>
      nodes.forEach((n) => (rows.push(n), walk(n.children)));
    walk(this.folderTree());
    return rows;
  });

  /** Root task nodes per folder (`null` = no folder; an unknown folder counts as none). */
  private readonly rootsByFolder = computed(() => {
    const folders = this.folderById();
    const map = new Map<number | null, TaskNode[]>();
    for (const node of this.tree()) {
      const id =
        node.task.folderId !== null && folders.has(node.task.folderId) ? node.task.folderId : null;
      map.set(id, [...(map.get(id) ?? []), node]);
    }
    return map;
  });

  /** Folder of a task: the folder of its root ancestor. */
  private folderOf(task: TaskListItem): number | null {
    let current = task;
    while (current.parentId !== null) {
      const parent = this.byId().get(current.parentId);
      if (!parent) break;
      current = parent;
    }
    return current.folderId !== null && this.folderById().has(current.folderId)
      ? current.folderId
      : null;
  }

  /** Root tasks and rolled-up time of every folder's subtree. */
  protected readonly folderTotals = computed(() => {
    const totals = new Map<number, FolderTotals>();
    const visit = (node: TaskFolderNode): FolderTotals => {
      const total: FolderTotals = { tasks: 0, estimate: null, booked: 0 };
      for (const child of node.children) {
        const sub = visit(child);
        total.tasks += sub.tasks;
        total.booked += sub.booked;
        if (sub.estimate !== null) total.estimate = (total.estimate ?? 0) + sub.estimate;
      }
      for (const { task } of this.rootsByFolder().get(node.folder.id) ?? []) {
        total.tasks++;
        total.booked += task.rolledUpBookedMinutes;
        if (task.estimatedMinutes !== null)
          total.estimate = (total.estimate ?? 0) + task.estimatedMinutes;
      }
      totals.set(node.folder.id, total);
      return total;
    };
    this.folderTree().forEach(visit);
    return totals;
  });

  /**
   * Visible rows: folders (subfolders first, then their tasks), then the tasks without folder.
   * Without filter, collapsed folders / tasks hide their content; with a filter, the matches are
   * shown with their ancestors (dimmed) and their folders, everything expanded.
   */
  protected readonly rows = computed<ListRow[]>(() => {
    const filtering = this.isFiltered();
    const { tasks: collapsedTasks, folders: collapsedFolders } = this.collapsed();
    const roots = this.rootsByFolder();

    /** Rows of a task subtree; returns whether it holds something to show. */
    const taskRows = (node: TaskNode, depth: number, out: ListRow[]): boolean => {
      const inner: ListRow[] = [];
      let childMatch = false;
      for (const child of node.children)
        childMatch = taskRows(child, depth + 1, inner) || childMatch;
      const self = !filtering || this.matches(node.task);
      if (!self && !childMatch) return false;
      out.push({ kind: 'TASK', key: `t${node.task.id}`, node, depth, dimmed: !self });
      if (filtering || !collapsedTasks.has(node.task.id)) out.push(...inner);
      return true;
    };

    const folderRows = (node: TaskFolderNode, out: ListRow[]): boolean => {
      const inner: ListRow[] = [];
      let any = false;
      for (const child of node.children) any = folderRows(child, inner) || any;
      for (const task of roots.get(node.folder.id) ?? [])
        any = taskRows(task, node.depth + 1, inner) || any;
      if (filtering && !any) return false;
      out.push({
        kind: 'FOLDER',
        key: `f${node.folder.id}`,
        folder: node.folder,
        depth: node.depth,
      });
      if (filtering || !collapsedFolders.has(node.folder.id)) out.push(...inner);
      return true;
    };

    const rows: ListRow[] = [];
    for (const node of this.folderTree()) folderRows(node, rows);
    const unfiled: ListRow[] = [];
    for (const task of roots.get(null) ?? []) taskRows(task, 0, unfiled);
    if (this.folders.value().length > 0 && (unfiled.length > 0 || !filtering)) {
      rows.push({ kind: 'UNFILED', key: 'unfiled', depth: 0 });
    }
    rows.push(...unfiled);
    return rows;
  });

  protected toggleCollapsed(id: number): void {
    this.setCollapsed((state) =>
      state.tasks.has(id) ? state.tasks.delete(id) : state.tasks.add(id),
    );
  }

  protected toggleFolder(id: number): void {
    this.setCollapsed((state) =>
      state.folders.has(id) ? state.folders.delete(id) : state.folders.add(id),
    );
  }

  protected expandAll(): void {
    this.setCollapsed((state) => (state.tasks.clear(), state.folders.clear()));
  }

  protected collapseAll(): void {
    this.setCollapsed((state) => {
      this.tasks
        .value()
        .filter((t) => t.childCount > 0)
        .forEach((t) => state.tasks.add(t.id));
      this.folders.value().forEach((f) => state.folders.add(f.id));
    });
  }

  private setCollapsed(
    change: (state: { tasks: Set<number>; folders: Set<number> }) => void,
  ): void {
    const next = {
      tasks: new Set(this.collapsed().tasks),
      folders: new Set(this.collapsed().folders),
    };
    change(next);
    this.collapsed.set(next);
    writeStorage(
      collapsedKey(this.projectCode()),
      JSON.stringify({ tasks: [...next.tasks], folders: [...next.folders] }),
    );
  }

  // ----- Board -----

  protected readonly columns = computed(() => {
    const tasks = this.tasks
      .value()
      .filter((t) => this.matches(t) && (!this.leavesOnly() || t.childCount === 0))
      .sort((a, b) => a.code.localeCompare(b.code));
    return TASK_STATUSES.filter((s) => this.selectedStatuses().has(s)).map((status) => ({
      status,
      tasks: tasks.filter((t) => t.status === status),
    }));
  });

  protected parentTitle(task: TaskListItem): string | null {
    return task.parentId === null ? null : (this.byId().get(task.parentId)?.title ?? null);
  }

  protected readonly dropStatus = signal<TaskStatus | null>(null);

  protected async dropOnColumn(event: DragEvent, status: TaskStatus): Promise<void> {
    event.preventDefault();
    this.dropStatus.set(null);
    const drag = this.drag();
    this.drag.set(null);
    const task =
      drag?.kind === 'TASK' ? this.tasks.value().find((t) => t.code === drag.code) : undefined;
    if (task) {
      await this.changeStatus(task, status);
    }
  }

  /** Optimistic status change: applied at once, rolled back if the API refuses. */
  private async changeStatus(task: TaskListItem, status: TaskStatus): Promise<void> {
    if (task.status === status) return;
    this.patch(task.id, { status });
    try {
      this.patch(
        task.id,
        await firstValueFrom(this.service.updateStatus(this.projectCode(), task.code, status)),
      );
    } catch {
      this.patch(task.id, { status: task.status });
    }
  }

  private patch(id: number, change: Partial<TaskListItem>): void {
    this.tasks.update((tasks) => tasks.map((t) => (t.id === id ? { ...t, ...change } : t)));
  }

  // ----- Drag-and-drop (list: reorder / nest / file; board: status) -----

  protected readonly drag = signal<DragItem | null>(null);
  protected readonly dropTarget = signal<{ key: string; placement: DropPlacement } | null>(null);

  protected startDrag(event: DragEvent, item: DragItem): void {
    event.stopPropagation();
    this.drag.set(item);
    event.dataTransfer?.setData(
      'text/plain',
      item.kind === 'TASK' ? item.code : `folder:${item.id}`,
    );
  }

  protected isTaskDragged(code: string): boolean {
    const drag = this.drag();
    return drag?.kind === 'TASK' && drag.code === code;
  }

  protected isDragged(row: ListRow): boolean {
    const drag = this.drag();
    if (!drag) return false;
    return drag.kind === 'TASK'
      ? row.kind === 'TASK' && row.node.task.code === drag.code
      : row.kind === 'FOLDER' && row.folder.id === drag.id;
  }

  /** Placements allowed for the dragged item over `row` (empty = not a drop target). */
  private allowedPlacements(row: ListRow): readonly DropPlacement[] {
    const drag = this.drag();
    if (!drag) return [];
    if (drag.kind === 'TASK') {
      const dragged = this.tasks.value().find((t) => t.code === drag.code);
      if (!dragged) return [];
      if (row.kind === 'TASK') {
        const target = row.node.task;
        return target.id === dragged.id || this.isDescendant(target.id, dragged.id)
          ? []
          : ['BEFORE', 'INSIDE', 'AFTER'];
      }
      return ['INSIDE'];
    }
    if (row.kind === 'TASK') return [];
    if (row.kind === 'UNFILED') return ['INSIDE'];
    return row.folder.id === drag.id || this.folderDescendantIds(drag.id).includes(row.folder.id)
      ? []
      : ['BEFORE', 'INSIDE', 'AFTER'];
  }

  protected onRowDragOver(event: DragEvent, row: ListRow): void {
    const allowed = this.allowedPlacements(row);
    if (!allowed.length) {
      this.dropTarget.set(null);
      return;
    }
    event.preventDefault();
    let placement: DropPlacement = 'INSIDE';
    if (allowed.length > 1) {
      const element = event.currentTarget as HTMLElement;
      const ratio = (event.clientY - element.getBoundingClientRect().top) / element.offsetHeight;
      placement = ratio < 0.25 ? 'BEFORE' : ratio > 0.75 ? 'AFTER' : 'INSIDE';
    }
    this.dropTarget.set({ key: row.key, placement });
  }

  protected async dropOnRow(event: DragEvent, row: ListRow): Promise<void> {
    event.preventDefault();
    const drop = this.dropTarget();
    const drag = this.drag();
    this.endDrag();
    if (!drop || !drag || drop.key !== row.key) return;

    try {
      if (drag.kind === 'TASK') {
        await this.dropTask(drag.code, row, drop.placement);
      } else {
        await this.dropFolder(drag.id, row, drop.placement);
      }
    } catch {
      // Error already notified (budget 409, cycle 400); the reload shows the real tree.
    }
    this.reload();
  }

  private async dropTask(code: string, row: ListRow, placement: DropPlacement): Promise<void> {
    const dragged = this.tasks.value().find((t) => t.code === code);
    if (!dragged) return;
    if (row.kind === 'FOLDER' || row.kind === 'UNFILED') {
      await this.moveTaskToFolder(dragged, row.kind === 'FOLDER' ? row.folder.id : null);
      if (row.kind === 'FOLDER' && this.collapsed().folders.has(row.folder.id))
        this.toggleFolder(row.folder.id);
      return;
    }
    const target = row.node.task;
    if (placement === 'INSIDE') {
      await firstValueFrom(
        this.service.move(this.projectCode(), dragged.code, target.code, target.childCount),
      );
      if (this.collapsed().tasks.has(target.id)) this.toggleCollapsed(target.id);
      return;
    }
    // Position among the new siblings, the dragged task excluded (as the API counts them).
    const siblings = this.tasks
      .value()
      .filter(
        (t) =>
          t.parentId === target.parentId &&
          (target.parentId !== null || t.folderId === target.folderId) &&
          t.id !== dragged.id,
      )
      .sort((a, b) => a.position - b.position || a.id - b.id);
    const index = siblings.findIndex((t) => t.id === target.id);
    const parentCode =
      target.parentId === null ? null : (this.byId().get(target.parentId)?.code ?? null);
    await firstValueFrom(
      this.service.move(
        this.projectCode(),
        dragged.code,
        parentCode,
        placement === 'BEFORE' ? index : index + 1,
        target.parentId === null ? target.folderId : null,
      ),
    );
  }

  private async dropFolder(id: number, row: ListRow, placement: DropPlacement): Promise<void> {
    if (row.kind === 'TASK') return;
    if (row.kind === 'UNFILED' || placement === 'INSIDE') {
      const parentId = row.kind === 'FOLDER' ? row.folder.id : null;
      await this.moveFolderInto(id, parentId);
      if (parentId !== null && this.collapsed().folders.has(parentId)) this.toggleFolder(parentId);
      return;
    }
    const target = row.folder;
    const siblings = this.folders
      .value()
      .filter((f) => f.parentId === target.parentId && f.id !== id)
      .sort((a, b) => a.position - b.position || a.id - b.id);
    const index = siblings.findIndex((f) => f.id === target.id);
    await firstValueFrom(
      this.service.moveFolder(
        this.projectCode(),
        id,
        target.parentId,
        placement === 'BEFORE' ? index : index + 1,
      ),
    );
  }

  protected endDrag(): void {
    this.drag.set(null);
    this.dropTarget.set(null);
    this.dropStatus.set(null);
  }

  /** Whether `id` is in the subtree of `ancestorId`. */
  private isDescendant(id: number, ancestorId: number): boolean {
    let current = this.byId().get(id)?.parentId ?? null;
    while (current !== null) {
      if (current === ancestorId) return true;
      current = this.byId().get(current)?.parentId ?? null;
    }
    return false;
  }

  private folderDescendantIds(id: number): number[] {
    const children = this.folders.value().filter((f) => f.parentId === id);
    return children.flatMap((child) => [child.id, ...this.folderDescendantIds(child.id)]);
  }

  // ----- Moves (drag-and-drop and "Move to…") -----

  /** Files a task (a subtask becomes a root task) last in `folderId` (`null` = no folder). */
  private async moveTaskToFolder(task: TaskListItem, folderId: number | null): Promise<void> {
    const position = this.tasks
      .value()
      .filter((t) => t.parentId === null && t.folderId === folderId && t.id !== task.id).length;
    await firstValueFrom(
      this.service.move(this.projectCode(), task.code, null, position, folderId),
    );
  }

  /** Moves a folder last into `parentId` (`null` = top level). */
  private async moveFolderInto(id: number, parentId: number | null): Promise<void> {
    const position = this.folders
      .value()
      .filter((f) => f.parentId === parentId && f.id !== id).length;
    await firstValueFrom(this.service.moveFolder(this.projectCode(), id, parentId, position));
  }

  protected openMoveTask(task: TaskListItem): void {
    const isSubtask = task.parentId !== null;
    this.panel
      .open<MoveTarget>(MoveToPanel, {
        title: 'Move to…',
        subtitle: `${task.code} — ${task.title}`,
        inputs: {
          folders: this.folders.value(),
          currentId: isSubtask ? null : task.folderId,
          hint: isSubtask
            ? 'This subtask leaves its parent and becomes a top-level task of the chosen folder.'
            : null,
        },
      })
      .closed.then(async (target) => {
        if (!target) return;
        try {
          await this.moveTaskToFolder(task, target.folderId);
          this.notifications.success(
            'Task moved',
            `${task.code} → ${this.folderLabel(target.folderId)}`,
          );
        } catch {
          // Error already notified by errorInterceptor.
        }
        this.reload();
      });
  }

  protected openMoveFolder(folder: TaskFolder): void {
    this.panel
      .open<MoveTarget>(MoveToPanel, {
        title: 'Move to…',
        subtitle: folder.name,
        inputs: {
          folders: this.folders.value(),
          currentId: folder.parentId,
          excludedIds: [folder.id, ...this.folderDescendantIds(folder.id)],
          noneLabel: 'Top level',
        },
      })
      .closed.then(async (target) => {
        if (!target) return;
        try {
          await this.moveFolderInto(folder.id, target.folderId);
          this.notifications.success('Folder moved', folder.name);
        } catch {
          // Error already notified by errorInterceptor.
        }
        this.reload();
      });
  }

  private folderLabel(id: number | null): string {
    const folder = id === null ? undefined : this.folderById().get(id);
    return folder ? folderPath(folder, this.folders.value()) : 'No folder';
  }

  // ----- Radial menus (right click, or the "…" buttons) -----

  protected openTaskMenu(event: MouseEvent, task: TaskListItem): void {
    this.radial.open(event, [
      { label: 'Open', icon: 'fas fa-arrow-right', run: () => this.openTask(task) },
      { label: 'Edit', icon: 'fas fa-pen', run: () => this.openEdit(task) },
      { label: 'Add subtask', icon: 'fas fa-plus', run: () => this.openCreate(task) },
      { label: 'Change status', icon: 'fas fa-flag', run: () => this.openStatusMenu(event, task) },
      { label: 'Move to…', icon: 'fas fa-folder-open', run: () => this.openMoveTask(task) },
      {
        label: 'Copy code',
        icon: 'fas fa-copy',
        run: () =>
          this.clipboard.copy(task.code, { successTitle: 'Code copied', successDetail: task.code }),
      },
      {
        label: 'Delete',
        icon: 'fas fa-trash',
        color: DANGER,
        bg: DANGER,
        run: () => this.remove(task),
      },
    ]);
  }

  /** Second ring at the same place: one button per status (the current one disabled). */
  private openStatusMenu(event: MouseEvent, task: TaskListItem): void {
    this.radial.open(
      event,
      TASK_STATUSES.map<RadialMenuAction>((status) => ({
        label: TASK_STATUS_META[status].label + (task.status === status ? ' (current)' : ''),
        icon: TASK_STATUS_META[status].icon,
        color: TASK_STATUS_META[status].color,
        bg: TASK_STATUS_META[status].color,
        disabled: task.status === status,
        run: () => void this.changeStatus(task, status),
      })),
    );
  }

  protected openFolderMenu(event: MouseEvent, folder: TaskFolder): void {
    const collapsed = this.collapsed().folders.has(folder.id);
    this.radial.open(event, [
      {
        label: 'New task here',
        icon: 'fas fa-plus',
        disabled: !this.canCreate(),
        run: () => this.openCreate(null, folder.id),
      },
      {
        label: 'New subfolder',
        icon: 'fas fa-folder-plus',
        run: () => this.openCreateFolder(folder),
      },
      { label: 'Rename', icon: 'fas fa-i-cursor', run: () => this.openRenameFolder(folder) },
      { label: 'Move to…', icon: 'fas fa-folder-open', run: () => this.openMoveFolder(folder) },
      {
        label: collapsed ? 'Expand' : 'Collapse',
        icon: collapsed ? 'fas fa-chevron-down' : 'fas fa-chevron-up',
        run: () => this.toggleFolder(folder.id),
      },
      {
        label: 'Delete',
        icon: 'fas fa-trash',
        color: DANGER,
        bg: DANGER,
        run: () => this.removeFolder(folder),
      },
    ]);
  }

  protected openUnfiledMenu(event: MouseEvent): void {
    this.radial.open(event, [
      {
        label: 'New task',
        icon: 'fas fa-plus',
        disabled: !this.canCreate(),
        run: () => this.openCreate(),
      },
      { label: 'New folder', icon: 'fas fa-folder-plus', run: () => this.openCreateFolder(null) },
    ]);
  }

  protected openRowMenu(event: MouseEvent, row: ListRow): void {
    if (row.kind === 'TASK') this.openTaskMenu(event, row.node.task);
    else if (row.kind === 'FOLDER') this.openFolderMenu(event, row.folder);
    else this.openUnfiledMenu(event);
  }

  private openTask(task: TaskListItem): void {
    this.router.navigate(this.tenants.link('projects', this.projectCode(), 'tasks', task.code));
  }

  // ----- Folders -----

  protected openCreateFolder(parent: TaskFolder | null): void {
    this.panel
      .open<TaskFolder>(FolderFormPanel, {
        title: parent ? 'New subfolder' : 'New folder',
        inputs: {
          projectCode: this.projectCode(),
          parentId: parent?.id ?? null,
          parentPath: parent ? folderPath(parent, this.folders.value()) : null,
        },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Folder created', saved.name);
          if (parent && this.collapsed().folders.has(parent.id)) this.toggleFolder(parent.id);
          this.folders.reload();
        }
      });
  }

  protected openRenameFolder(folder: TaskFolder): void {
    this.panel
      .open<TaskFolder>(FolderFormPanel, {
        title: 'Rename folder',
        subtitle: folder.name,
        inputs: { projectCode: this.projectCode(), folder },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Folder renamed', saved.name);
          this.folders.reload();
        }
      });
  }

  protected async removeFolder(folder: TaskFolder): Promise<void> {
    const subfolders = this.folderDescendantIds(folder.id).length;
    const tasks = this.folderTotals().get(folder.id)?.tasks ?? 0;
    const lines = [`Delete folder "${folder.name}"?`];
    if (subfolders > 0)
      lines.push(`Its ${subfolders} subfolder${subfolders > 1 ? 's' : ''} will be deleted too.`);
    if (tasks > 0)
      lines.push(
        `Its ${tasks} task${tasks > 1 ? 's' : ''} will go back to "No folder" (nothing is deleted).`,
      );
    if (!confirm(lines.join('\n'))) return;
    try {
      await firstValueFrom(this.service.deleteFolder(this.projectCode(), folder.id));
      this.notifications.success('Folder deleted', folder.name);
      this.reload();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  // ----- Tasks -----

  protected canCreate = computed(() => this.categories.value().length > 0);

  /** New root task (optionally in `folderId`) or subtask of `parent`. */
  protected openCreate(parent: TaskListItem | null = null, folderId: number | null = null): void {
    const folder = folderId === null ? undefined : this.folderById().get(folderId);
    this.panel
      .open<TaskDetails>(TaskFormPanel, {
        title: parent ? 'New subtask' : 'New task',
        subtitle: parent
          ? `${parent.code} — ${parent.title}`
          : folder
            ? `In ${folderPath(folder, this.folders.value())}`
            : undefined,
        width: '40rem',
        inputs: {
          projectCode: this.projectCode(),
          categories: this.categories.value(),
          members: this.members.value(),
          folders: this.folders.value(),
          parentCode: parent?.code ?? null,
          folderId,
        },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Task created', `${saved.code} — ${saved.title}`);
          if (parent && this.collapsed().tasks.has(parent.id)) this.toggleCollapsed(parent.id);
          if (folderId !== null && this.collapsed().folders.has(folderId))
            this.toggleFolder(folderId);
          this.reload();
        }
      });
  }

  protected async openEdit(task: TaskListItem): Promise<void> {
    let details: TaskDetails;
    try {
      details = await firstValueFrom(this.service.get(this.projectCode(), task.code));
    } catch {
      return;
    }
    this.panel
      .open<TaskDetails>(TaskFormPanel, {
        title: 'Edit task',
        subtitle: `${task.code} — ${task.title}`,
        width: '40rem',
        inputs: {
          projectCode: this.projectCode(),
          categories: this.categories.value(),
          members: this.members.value(),
          folders: this.folders.value(),
          task: details,
        },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Task updated', saved.code);
          this.reload();
        }
      });
  }

  protected async remove(task: TaskListItem): Promise<void> {
    const descendants = this.countDescendants(task.id);
    const lines = [`Delete task ${task.code} "${task.title}"?`];
    if (descendants > 0) {
      lines.push(`Its ${descendants} subtask${descendants > 1 ? 's' : ''} will be deleted too.`);
    }
    if (task.rolledUpBookedMinutes > 0) {
      lines.push(
        `${formatDuration(task.rolledUpBookedMinutes)} of booked time will no longer count in the parent's progress.`,
      );
    }
    if (!confirm(lines.join('\n'))) {
      return;
    }
    try {
      await firstValueFrom(this.service.delete(this.projectCode(), task.code));
      this.notifications.success('Task deleted', task.code);
      this.reload();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  private countDescendants(id: number): number {
    const children = this.tasks.value().filter((t) => t.parentId === id);
    return children.reduce((sum, child) => sum + 1 + this.countDescendants(child.id), 0);
  }

  protected openExport(): void {
    this.panel.open<boolean>(TimeExportPanel, {
      title: 'Export time',
      subtitle: this.projectCode(),
      inputs: { projectCode: this.projectCode() },
    });
  }

  protected readonly durationOf = formatDuration;
}
