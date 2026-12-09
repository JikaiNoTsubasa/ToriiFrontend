import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { NotificationService } from '../../../core/notifications/notification.service';
import {
  buildTaskTree,
  formatDuration,
  TASK_STATUS_META,
  TASK_STATUSES,
  TaskDetails,
  TaskListItem,
  TaskNode,
  TaskStatus,
} from '../../../core/services/task.models';
import { TaskService } from '../../../core/services/task.service';
import { FilterMenu, FilterOption, FilterPreset } from '../../../shared/filter-menu/filter-menu';
import { SidePanelService } from '../../../shared/side-panel/side-panel.service';
import { TimeProgress } from '../../../shared/time-progress/time-progress';
import { TaskFormPanel } from './task-form-panel/task-form-panel';

type TaskView = 'LIST' | 'BOARD';

/** Where a dragged row lands relative to the row under the pointer. */
type DropPlacement = 'BEFORE' | 'INSIDE' | 'AFTER';

/** One visible row of the tree; `dimmed` = shown only as the ancestor of a match. */
interface TaskRow {
  node: TaskNode;
  dimmed: boolean;
}

const VIEW_KEY = 'torii.tasks.view';
const collapsedKey = (projectCode: string) => `torii.tasks.collapsed.${projectCode}`;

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

/**
 * Tasks tab of a project: a tree list (expand / collapse, drag-and-drop to reorder or nest) or
 * a board by status (drag a card to change its status), with the same client-side filters.
 */
@Component({
  selector: 'app-project-tasks',
  imports: [RouterLink, FilterMenu, TimeProgress],
  templateUrl: './project-tasks.html',
})
export class ProjectTasks {
  private readonly service = inject(TaskService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);

  readonly projectCode = input.required<string>();

  protected readonly tasks = this.service.tasks(() => this.projectCode());
  protected readonly categories = this.service.categories(() => this.projectCode());
  protected readonly members = this.service.members(() => this.projectCode());

  protected readonly statuses = TASK_STATUSES;
  protected readonly statusMeta = TASK_STATUS_META;

  protected readonly view = signal<TaskView>(readStorage(VIEW_KEY) === 'BOARD' ? 'BOARD' : 'LIST');

  /** Collapsed task ids, remembered per project. */
  protected readonly collapsed = signal<ReadonlySet<number>>(new Set());

  constructor() {
    effect(() => writeStorage(VIEW_KEY, this.view()));
    effect(() => {
      const raw = readStorage(collapsedKey(this.projectCode()));
      let ids: number[] = [];
      try {
        ids = raw ? (JSON.parse(raw) as number[]) : [];
      } catch {
        ids = [];
      }
      this.collapsed.set(new Set(ids));
    });
  }

  // ----- Filters (client-side) -----

  protected readonly search = signal('');
  protected readonly selectedStatuses = signal<ReadonlySet<string>>(new Set(TASK_STATUSES));
  protected readonly selectedCategories = signal<ReadonlySet<string> | null>(null);
  protected readonly selectedResponsibles = signal<ReadonlySet<string> | null>(null);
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

  /** `null` selection = every option (the option lists load asynchronously). */
  protected readonly effectiveCategories = computed(
    () => this.selectedCategories() ?? new Set(this.categoryOptions().map((o) => o.value)),
  );
  protected readonly effectiveResponsibles = computed(
    () => this.selectedResponsibles() ?? new Set(this.responsibleOptions().map((o) => o.value)),
  );

  protected readonly isFiltered = computed(
    () =>
      this.search().trim() !== '' ||
      this.selectedStatuses().size !== TASK_STATUSES.length ||
      this.selectedCategories() !== null ||
      this.selectedResponsibles() !== null,
  );

  protected resetFilters(): void {
    this.search.set('');
    this.selectedStatuses.set(new Set(TASK_STATUSES));
    this.selectedCategories.set(null);
    this.selectedResponsibles.set(null);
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
    const responsibles = this.effectiveResponsibles();
    if (this.selectedResponsibles() !== null) {
      const ok = task.responsibles.length
        ? task.responsibles.some((u) => responsibles.has(String(u.id)))
        : responsibles.has('NONE');
      if (!ok) return false;
    }
    return true;
  }

  // ----- Tree -----

  protected readonly tree = computed(() => buildTaskTree(this.tasks.value()));

  private readonly byId = computed(() => new Map(this.tasks.value().map((t) => [t.id, t])));

  /**
   * Visible rows: every node while not filtering (collapsed subtrees hidden); when filtering,
   * the matches with their ancestors (dimmed), everything expanded.
   */
  protected readonly rows = computed<TaskRow[]>(() => {
    const rows: TaskRow[] = [];
    const filtering = this.isFiltered();
    const collapsed = this.collapsed();

    const walk = (nodes: TaskNode[]): void => {
      for (const node of nodes) {
        rows.push({ node, dimmed: false });
        if (!collapsed.has(node.task.id)) walk(node.children);
      }
    };
    /** Rows of a subtree that holds a match; returns whether it does. */
    const filter = (node: TaskNode, out: TaskRow[]): boolean => {
      const childRows: TaskRow[] = [];
      let childMatch = false;
      for (const child of node.children) childMatch = filter(child, childRows) || childMatch;
      const self = this.matches(node.task);
      if (self || childMatch) {
        out.push({ node, dimmed: !self }, ...childRows);
        return true;
      }
      return false;
    };

    if (filtering) {
      for (const node of this.tree()) filter(node, rows);
    } else {
      walk(this.tree());
    }
    return rows;
  });

  protected toggleCollapsed(id: number): void {
    this.setCollapsed((set) => (set.has(id) ? set.delete(id) : set.add(id)));
  }

  protected expandAll(): void {
    this.setCollapsed((set) => set.clear());
  }

  protected collapseAll(): void {
    this.setCollapsed((set) =>
      this.tasks
        .value()
        .filter((t) => t.childCount > 0)
        .forEach((t) => set.add(t.id)),
    );
  }

  private setCollapsed(change: (set: Set<number>) => void): void {
    const next = new Set(this.collapsed());
    change(next);
    this.collapsed.set(next);
    writeStorage(collapsedKey(this.projectCode()), JSON.stringify([...next]));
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

  protected readonly dragCode = signal<string | null>(null);
  protected readonly dropStatus = signal<TaskStatus | null>(null);

  protected async dropOnColumn(event: DragEvent, status: TaskStatus): Promise<void> {
    event.preventDefault();
    this.dropStatus.set(null);
    const code = this.dragCode();
    this.dragCode.set(null);
    const task = this.tasks.value().find((t) => t.code === code);
    if (!task || task.status === status) {
      return;
    }
    // Optimistic: the card moves at once, rolled back if the API refuses.
    this.patch(task.id, { status });
    try {
      const saved = await firstValueFrom(
        this.service.updateStatus(this.projectCode(), task.code, status),
      );
      this.patch(task.id, saved);
    } catch {
      this.patch(task.id, { status: task.status });
    }
  }

  private patch(id: number, change: Partial<TaskListItem>): void {
    this.tasks.update((tasks) => tasks.map((t) => (t.id === id ? { ...t, ...change } : t)));
  }

  // ----- List drag-and-drop (reorder / nest) -----

  protected readonly dropTarget = signal<{ id: number; placement: DropPlacement } | null>(null);

  protected onRowDragOver(event: DragEvent, target: TaskListItem): void {
    const dragged = this.tasks.value().find((t) => t.code === this.dragCode());
    if (!dragged || dragged.id === target.id || this.isDescendant(target.id, dragged.id)) {
      this.dropTarget.set(null);
      return;
    }
    event.preventDefault();
    const row = event.currentTarget as HTMLElement;
    const ratio = (event.clientY - row.getBoundingClientRect().top) / row.offsetHeight;
    const placement: DropPlacement = ratio < 0.25 ? 'BEFORE' : ratio > 0.75 ? 'AFTER' : 'INSIDE';
    this.dropTarget.set({ id: target.id, placement });
  }

  protected async dropOnRow(event: DragEvent, target: TaskListItem): Promise<void> {
    event.preventDefault();
    const drop = this.dropTarget();
    const dragged = this.tasks.value().find((t) => t.code === this.dragCode());
    this.dropTarget.set(null);
    this.dragCode.set(null);
    if (!drop || !dragged || drop.id !== target.id) {
      return;
    }

    let parentCode: string | null;
    let position: number;
    if (drop.placement === 'INSIDE') {
      parentCode = target.code;
      position = target.childCount; // last
    } else {
      parentCode =
        target.parentId === null ? null : (this.byId().get(target.parentId)?.code ?? null);
      // Position among the new siblings, the dragged task excluded (as the API counts them).
      const siblings = this.tasks
        .value()
        .filter((t) => t.parentId === target.parentId && t.id !== dragged.id)
        .sort((a, b) => a.position - b.position || a.id - b.id);
      const index = siblings.findIndex((t) => t.id === target.id);
      position = drop.placement === 'BEFORE' ? index : index + 1;
    }

    try {
      await firstValueFrom(
        this.service.move(this.projectCode(), dragged.code, parentCode, position),
      );
      if (drop.placement === 'INSIDE' && this.collapsed().has(target.id)) {
        this.toggleCollapsed(target.id);
      }
    } catch {
      // Error already notified (budget 409, cycle 400); the reload shows the real tree.
    }
    this.tasks.reload();
  }

  protected endDrag(): void {
    this.dragCode.set(null);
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

  // ----- Actions -----

  protected canCreate = computed(() => this.categories.value().length > 0);

  protected openCreate(parent: TaskListItem | null = null): void {
    this.panel
      .open<TaskDetails>(TaskFormPanel, {
        title: parent ? 'New subtask' : 'New task',
        subtitle: parent ? `${parent.code} — ${parent.title}` : undefined,
        width: '40rem',
        inputs: {
          projectCode: this.projectCode(),
          categories: this.categories.value(),
          members: this.members.value(),
          parentCode: parent?.code ?? null,
        },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Task created', `${saved.code} — ${saved.title}`);
          if (parent && this.collapsed().has(parent.id)) {
            this.toggleCollapsed(parent.id);
          }
          this.tasks.reload();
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
          task: details,
        },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Task updated', saved.code);
          this.tasks.reload();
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
      this.tasks.reload();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  private countDescendants(id: number): number {
    const children = this.tasks.value().filter((t) => t.parentId === id);
    return children.reduce((sum, child) => sum + 1 + this.countDescendants(child.id), 0);
  }

  protected readonly durationOf = formatDuration;
}
