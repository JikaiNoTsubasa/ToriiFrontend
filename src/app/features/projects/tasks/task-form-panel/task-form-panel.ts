import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, required, submit, validate } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import {
  buildFolderTree,
  formatDuration,
  MAX_ESTIMATE_MINUTES,
  parseDuration,
  TASK_STATUS_META,
  TASK_STATUSES,
  TaskCategory,
  TaskDetails,
  TaskFolder,
  TaskFolderNode,
  TaskStatus,
} from '../../../../core/services/task.models';
import { TaskService } from '../../../../core/services/task.service';
import { UserRef } from '../../../../core/services/ticket.models';
import { RichTextEditorComponent } from '../../../../shared/rich-text-editor/rich-text-editor';
import { SidePanelRef } from '../../../../shared/side-panel/side-panel.models';

/** Form model; `<select>` values are strings, the estimate is the typed duration. */
interface TaskForm {
  title: string;
  category: string;
  status: TaskStatus;
  estimate: string;
  description: string;
  /** Folder of a root task ('' = no folder). */
  folder: string;
}

/**
 * Side panel form creating a task (at the root or under `parentCode`) or updating `task`.
 * Shows the parent's remaining budget and blocks an estimate above it (the API checks it too).
 * Closes the panel with the saved {@link TaskDetails}.
 */
@Component({
  selector: 'app-task-form-panel',
  imports: [FormField, RichTextEditorComponent],
  templateUrl: './task-form-panel.html',
})
export class TaskFormPanel {
  private readonly service = inject(TaskService);
  protected readonly ref = inject<SidePanelRef<TaskDetails>>(SidePanelRef);

  readonly projectCode = input.required<string>();
  readonly categories = input.required<readonly TaskCategory[]>();
  readonly members = input.required<readonly UserRef[]>();
  /** Task to edit; `null` creates a new one. */
  readonly task = input<TaskDetails | null>(null);
  /** Parent of a new task (`null` = root task); ignored when editing. */
  readonly parentCode = input<string | null>(null);
  /** Folders of the project (a root task can be filed in one). */
  readonly folders = input<readonly TaskFolder[]>([]);
  /** Folder of a new root task (`null` = no folder); ignored when editing. */
  readonly folderId = input<number | null>(null);
  /** Ticket a new root task is created for; ignored when editing. */
  readonly ticketNumber = input<string | null>(null);
  /** Prefilled title of a new task (e.g. the ticket's title). */
  readonly initialTitle = input('');

  protected readonly statuses = TASK_STATUSES;
  protected readonly statusMeta = TASK_STATUS_META;
  protected readonly isEdit = computed(() => this.task() !== null);
  protected readonly saving = signal(false);

  /** Only root tasks are filed in folders (a subtask follows its parent). */
  protected readonly isRoot = computed(() => {
    const task = this.task();
    return task ? task.parentId === null : this.parentCode() === null;
  });

  /** Folder choices in tree order, indented by depth. */
  protected readonly folderChoices = computed(() => {
    const choices: { id: number; label: string }[] = [];
    const walk = (nodes: TaskFolderNode[]) => {
      for (const node of nodes) {
        // Non-breaking spaces: a native <option> collapses regular ones.
        choices.push({
          id: node.folder.id,
          label: `${'\u00a0\u00a0\u00a0'.repeat(node.depth)}${node.folder.name}`,
        });
        walk(node.children);
      }
    };
    walk(buildFolderTree(this.folders()));
    return choices;
  });

  /** Parent of the task (edited task's parent, or the parent of the new task). */
  private readonly effectiveParentCode = computed(() => {
    const task = this.task();
    return task ? (task.parent?.code ?? undefined) : (this.parentCode() ?? undefined);
  });
  protected readonly parent = this.service.task(
    () => this.projectCode(),
    () => this.effectiveParentCode(),
  );

  /**
   * What the parent still allows this task (`null` = no limit). When editing, the task's own
   * current estimate is given back to the budget.
   */
  protected readonly budget = computed(() => {
    const remaining = this.parent.value()?.remainingBudgetMinutes;
    if (remaining === null || remaining === undefined) {
      return null;
    }
    return remaining + (this.task()?.estimatedMinutes ?? 0);
  });

  /** Lowest estimate the edited task accepts: what its subtasks already use. */
  protected readonly minimum = computed(() => {
    const task = this.task();
    return task?.estimatedMinutes != null && task.remainingBudgetMinutes != null
      ? task.estimatedMinutes - task.remainingBudgetMinutes
      : 0;
  });

  /** Selected responsibles (outside the form model: a checklist). */
  protected readonly responsibleIds = linkedSignal<ReadonlySet<number>>(
    () => new Set(this.task()?.responsibles.map((u) => u.id) ?? []),
  );

  /** Members plus current responsibles who left the customer, so they stay visible. */
  protected readonly assignable = computed(() => {
    const members = [...this.members()];
    for (const user of this.task()?.responsibles ?? []) {
      if (!members.some((m) => m.id === user.id)) {
        members.push(user);
      }
    }
    return members;
  });

  private readonly model = linkedSignal<TaskForm>(() => {
    const task = this.task();
    const categories = this.categories();
    const preferred = categories.find((c) => c.name.toLowerCase() === 'other') ?? categories[0];
    return {
      title: task?.title ?? this.initialTitle(),
      category: task ? String(task.category.id) : preferred ? String(preferred.id) : '',
      status: task?.status ?? 'TODO',
      estimate: task?.estimatedMinutes != null ? formatDuration(task.estimatedMinutes) : '',
      description: task?.description ?? '',
      folder: String((task ? task.folderId : this.folderId()) ?? ''),
    };
  });
  protected readonly form = form(this.model, (path) => {
    required(path.title, { message: 'Title is required.' });
    maxLength(path.title, 200, { message: '200 characters maximum.' });
    required(path.category, { message: 'Select a category.' });
    validate(path.estimate, ({ value }) => {
      const minutes = parseDuration(value());
      if (minutes === null) return undefined;
      if (Number.isNaN(minutes) || minutes < 1 || minutes > MAX_ESTIMATE_MINUTES) {
        return { kind: 'duration', message: 'Enter a duration such as 90, 1h30 or 2h.' };
      }
      const budget = this.budget();
      if (budget !== null && minutes > budget) {
        return {
          kind: 'budget',
          message: `Above the parent's remaining budget (${formatDuration(budget)}).`,
        };
      }
      if (minutes < this.minimum()) {
        return {
          kind: 'minimum',
          message: `Subtasks already use ${formatDuration(this.minimum())}.`,
        };
      }
      return undefined;
    });
  });

  protected toggleResponsible(id: number): void {
    this.responsibleIds.update((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  protected durationOf(minutes: number): string {
    return formatDuration(minutes);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    await submit(this.form, async () => {
      const { title, category, status, estimate, description, folder } = this.model();
      const request = {
        title,
        description: description || null,
        categoryId: Number(category),
        estimatedMinutes: parseDuration(estimate),
        responsibleIds: [...this.responsibleIds()],
        status,
        folderId: this.isRoot() && folder ? Number(folder) : null,
      };
      const task = this.task();
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(
          task
            ? this.service.update(this.projectCode(), task.code, request)
            : this.service.create(this.projectCode(), {
                ...request,
                parentCode: this.parentCode(),
                ticketNumber: this.ticketNumber(),
              }),
        );
        this.ref.close(saved);
      } catch {
        // Error already notified by errorInterceptor; the panel stays open.
      } finally {
        this.saving.set(false);
      }
      return undefined;
    });
  }
}
