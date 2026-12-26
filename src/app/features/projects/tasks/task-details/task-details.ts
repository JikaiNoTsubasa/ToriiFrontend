import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ClipboardService } from '../../../../core/clipboard/clipboard.service';
import { NotificationService } from '../../../../core/notifications/notification.service';
import { InboxService } from '../../../../core/services/inbox.service';
import {
  formatDuration,
  MAX_ENTRY_MINUTES,
  parseDuration,
  TASK_STATUS_META,
  TaskActivity,
  TaskComment,
  TaskDetails as TaskDetailsDto,
  TaskFile,
  TimeEntry,
} from '../../../../core/services/task.models';
import { TaskService } from '../../../../core/services/task.service';
import { TenantService } from '../../../../core/tenancy/tenant.service';
import { Topbar } from '../../../../layout/topbar/topbar';
import { fileIcon, formatFileSize, saveBlob } from '../../../../shared/files/files';
import { isBlankHtml } from '../../../../shared/rich-text-editor/html-text';
import { RichTextEditorComponent } from '../../../../shared/rich-text-editor/rich-text-editor';
import { SidePanelService } from '../../../../shared/side-panel/side-panel.service';
import { timeAgo } from '../../../../shared/time-ago/time-ago';
import { TimeProgress } from '../../../../shared/time-progress/time-progress';
import { TaskFormPanel } from '../task-form-panel/task-form-panel';

type TaskTab = 'DISCUSSION' | 'TIME' | 'FILES' | 'HISTORY';

/** Booking form; `minutes` is the typed duration, `workDate` = `yyyy-MM-dd`. */
interface BookingForm {
  workDate: string;
  duration: string;
  comment: string;
}

function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Page of one task (`/projects/:code/tasks/:taskCode`): details, progress, subtasks, and the
 * Discussion / Time / Files / History tabs.
 */
@Component({
  selector: 'app-task-details',
  imports: [Topbar, RouterLink, DatePipe, FormField, RichTextEditorComponent, TimeProgress],
  templateUrl: './task-details.html',
})
export class TaskDetails {
  private readonly service = inject(TaskService);
  private readonly inbox = inject(InboxService);
  private readonly clipboard = inject(ClipboardService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);
  private readonly router = inject(Router);
  protected readonly tenants = inject(TenantService);

  /** Route parameters (withComponentInputBinding). */
  readonly code = input.required<string>();
  readonly taskCode = input.required<string>();

  protected readonly task = this.service.task(
    () => this.code(),
    () => this.taskCode(),
  );
  /** The project's tasks: subtasks of this one, with their progress. */
  private readonly projectTasks = this.service.tasks(() => this.code());
  private readonly categories = this.service.categories(() => this.code());
  private readonly members = this.service.members(() => this.code());

  protected readonly comments = this.service.comments(
    () => this.code(),
    () => this.taskCode(),
  );
  protected readonly entries = this.service.timeEntries(
    () => this.code(),
    () => this.taskCode(),
  );
  protected readonly files = this.service.files(
    () => this.code(),
    () => this.taskCode(),
  );
  protected readonly activities = this.service.activities(
    () => this.code(),
    () => this.taskCode(),
  );

  protected readonly statusMeta = TASK_STATUS_META;
  protected readonly tab = signal<TaskTab>('DISCUSSION');
  protected readonly busy = signal(false);

  constructor() {
    // Viewing the task reads its notifications.
    effect(() => void this.inbox.markTaskRead(this.taskCode()).catch(() => undefined));
  }

  protected readonly subtasks = computed(() => {
    const id = this.task.value()?.id;
    return this.projectTasks
      .value()
      .filter((t) => t.parentId === id)
      .sort((a, b) => a.position - b.position);
  });

  /** Reloads what a change of the task may affect. */
  private refreshTask(): void {
    this.task.reload();
    this.projectTasks.reload();
    this.activities.reload();
  }

  protected copyCode(code: string): void {
    this.clipboard.copy(code, { successTitle: 'Code copied', successDetail: code });
  }

  protected openEdit(): void {
    const task = this.task.value();
    if (!task) return;
    this.panel
      .open<TaskDetailsDto>(TaskFormPanel, {
        title: 'Edit task',
        subtitle: `${task.code} — ${task.title}`,
        width: '40rem',
        inputs: {
          projectCode: this.code(),
          categories: this.categories.value(),
          members: this.members.value(),
          task,
        },
      })
      .closed.then((saved) => {
        if (saved) {
          this.task.set(saved);
          this.notifications.success('Task updated', saved.code);
          this.refreshTask();
        }
      });
  }

  protected openCreateSubtask(): void {
    const task = this.task.value();
    if (!task) return;
    this.panel
      .open<TaskDetailsDto>(TaskFormPanel, {
        title: 'New subtask',
        subtitle: `${task.code} — ${task.title}`,
        width: '40rem',
        inputs: {
          projectCode: this.code(),
          categories: this.categories.value(),
          members: this.members.value(),
          parentCode: task.code,
        },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Subtask created', `${saved.code} — ${saved.title}`);
          this.refreshTask();
        }
      });
  }

  protected async remove(): Promise<void> {
    const task = this.task.value();
    if (!task) return;
    const lines = [`Delete task ${task.code} "${task.title}"?`];
    if (task.descendantCount > 0) {
      lines.push(
        `Its ${task.descendantCount} subtask${task.descendantCount > 1 ? 's' : ''} will be deleted too.`,
      );
    }
    if (task.rolledUpBookedMinutes > 0) {
      lines.push(
        `${formatDuration(task.rolledUpBookedMinutes)} of booked time will no longer count in the parent's progress.`,
      );
    }
    if (!confirm(lines.join('\n'))) return;

    this.busy.set(true);
    try {
      await firstValueFrom(this.service.delete(this.code(), task.code));
      this.notifications.success('Task deleted', task.code);
      this.router.navigate(
        task.parent
          ? this.tenants.link('projects', this.code(), 'tasks', task.parent.code)
          : this.tenants.link('projects', this.code()),
      );
    } catch {
      // Error already notified by errorInterceptor.
    } finally {
      this.busy.set(false);
    }
  }

  // ----- Discussion -----

  private readonly commentModel = signal({ content: '' });
  protected readonly commentForm = form(this.commentModel);
  /** Comment being edited (its draft lives in `editModel`). */
  protected readonly editingCommentId = signal<number | null>(null);
  private readonly editModel = signal({ content: '' });
  protected readonly editForm = form(this.editModel);

  protected async postComment(event: Event): Promise<void> {
    event.preventDefault();
    const content = this.commentModel().content;
    if (this.busy() || isBlankHtml(content)) return;
    await submit(this.commentForm, async () => {
      this.busy.set(true);
      try {
        await firstValueFrom(this.service.addComment(this.code(), this.taskCode(), content));
        this.commentModel.set({ content: '' });
        this.comments.reload();
        this.task.reload();
      } catch {
        // Error already notified by errorInterceptor.
      } finally {
        this.busy.set(false);
      }
      return undefined;
    });
  }

  protected startEdit(comment: TaskComment): void {
    this.editModel.set({ content: comment.content ?? '' });
    this.editingCommentId.set(comment.id);
  }

  protected async saveEdit(comment: TaskComment): Promise<void> {
    const content = this.editModel().content;
    if (isBlankHtml(content)) return;
    try {
      await firstValueFrom(
        this.service.updateComment(this.code(), this.taskCode(), comment.id, content),
      );
      this.editingCommentId.set(null);
      this.comments.reload();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  protected async deleteComment(comment: TaskComment): Promise<void> {
    if (!confirm('Delete this comment?')) return;
    try {
      await firstValueFrom(this.service.deleteComment(this.code(), this.taskCode(), comment.id));
      this.comments.reload();
      this.task.reload();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  // ----- Time -----

  /** Entry being edited (`null` = the form books a new entry). */
  protected readonly editingEntryId = signal<number | null>(null);
  protected readonly bookingOpen = signal(false);
  private readonly bookingModel = linkedSignal<BookingForm>(() => {
    this.taskCode();
    return { workDate: today(), duration: '', comment: '' };
  });
  protected readonly bookingForm = form(this.bookingModel, (path) => {
    maxLength(path.comment, 500, { message: '500 characters maximum.' });
  });

  protected readonly bookingMinutes = computed(() => {
    const minutes = parseDuration(this.bookingModel().duration);
    return minutes !== null &&
      !Number.isNaN(minutes) &&
      minutes >= 1 &&
      minutes <= MAX_ENTRY_MINUTES
      ? minutes
      : null;
  });

  protected readonly bookingError = computed(() => {
    const raw = this.bookingModel().duration;
    if (!raw.trim()) return null;
    if (this.bookingMinutes() === null)
      return `Enter a duration between 1m and ${formatDuration(MAX_ENTRY_MINUTES)}, e.g. 45m or 1h30.`;
    if (this.bookingModel().comment.length > 500)
      return 'The comment is limited to 500 characters.';
    if (this.bookingModel().workDate > today()) return 'The work date cannot be in the future.';
    return null;
  });

  /** Non-blocking warning: the booking takes the task over its estimate. */
  protected readonly overEstimateWarning = computed(() => {
    const task = this.task.value();
    const minutes = this.bookingMinutes();
    if (!task || task.estimatedMinutes === null || minutes === null) return null;
    const previous = this.entries.value().find((e) => e.id === this.editingEntryId())?.minutes ?? 0;
    const total = task.rolledUpBookedMinutes - previous + minutes;
    return total > task.estimatedMinutes
      ? `This booking takes the task to ${formatDuration(total)}, over its ${formatDuration(task.estimatedMinutes)} estimate (+${formatDuration(total - task.estimatedMinutes)}).`
      : null;
  });

  /** Booked time per user on this task (own entries only, not the subtasks'). */
  protected readonly totalsByUser = computed(() => {
    const totals = new Map<number, { name: string; avatarUrl: string; minutes: number }>();
    for (const entry of this.entries.value()) {
      const current = totals.get(entry.user.id) ?? {
        name: entry.user.displayName,
        avatarUrl: entry.user.avatarUrl,
        minutes: 0,
      };
      current.minutes += entry.minutes;
      totals.set(entry.user.id, current);
    }
    return [...totals.values()].sort((a, b) => b.minutes - a.minutes);
  });

  protected openBooking(): void {
    this.editingEntryId.set(null);
    this.bookingModel.set({ workDate: today(), duration: '', comment: '' });
    this.bookingOpen.set(true);
  }

  protected editEntry(entry: TimeEntry): void {
    this.editingEntryId.set(entry.id);
    this.bookingModel.set({
      workDate: entry.workDate,
      duration: formatDuration(entry.minutes),
      comment: entry.comment ?? '',
    });
    this.bookingOpen.set(true);
  }

  protected cancelBooking(): void {
    this.bookingOpen.set(false);
    this.editingEntryId.set(null);
  }

  protected async saveBooking(event: Event): Promise<void> {
    event.preventDefault();
    const minutes = this.bookingMinutes();
    if (minutes === null || this.bookingError() || this.busy()) return;
    const { workDate, comment } = this.bookingModel();
    const request = { workDate, minutes, comment: comment.trim() || null };
    const editingId = this.editingEntryId();
    this.busy.set(true);
    try {
      const result = await firstValueFrom(
        editingId === null
          ? this.service.bookTime(this.code(), this.taskCode(), request)
          : this.service.updateTimeEntry(this.code(), this.taskCode(), editingId, request),
      );
      if (result.progress.overBudget) {
        this.notifications.warning(
          'Time booked over the estimate',
          formatDuration(result.entry.minutes),
        );
      } else {
        this.notifications.success('Time booked', formatDuration(result.entry.minutes));
      }
      this.cancelBooking();
      this.entries.reload();
      this.refreshTask();
    } catch {
      // Error already notified by errorInterceptor.
    } finally {
      this.busy.set(false);
    }
  }

  protected async deleteEntry(entry: TimeEntry): Promise<void> {
    if (!confirm(`Delete this time entry (${formatDuration(entry.minutes)})?`)) return;
    try {
      await firstValueFrom(this.service.deleteTimeEntry(this.code(), this.taskCode(), entry.id));
      this.entries.reload();
      this.refreshTask();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  // ----- Files -----

  protected readonly uploading = signal(false);

  protected async upload(event: Event): Promise<void> {
    const inputElement = event.target as HTMLInputElement;
    const files = Array.from(inputElement.files ?? []);
    inputElement.value = '';
    if (!files.length) return;
    this.uploading.set(true);
    try {
      const uploaded = await firstValueFrom(
        this.service.uploadFiles(this.code(), this.taskCode(), files),
      );
      this.notifications.success(
        uploaded.length > 1 ? `${uploaded.length} files uploaded` : 'File uploaded',
        uploaded.map((f) => f.fileName).join(', '),
      );
      this.files.reload();
      this.activities.reload();
    } catch {
      // Error already notified by errorInterceptor.
    } finally {
      this.uploading.set(false);
    }
  }

  protected async download(file: TaskFile): Promise<void> {
    try {
      saveBlob(
        await firstValueFrom(this.service.downloadFile(this.code(), this.taskCode(), file.id)),
        file.fileName,
      );
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  protected async deleteFile(file: TaskFile): Promise<void> {
    if (!confirm(`Remove "${file.fileName}" from the task?`)) return;
    try {
      await firstValueFrom(this.service.deleteFile(this.code(), this.taskCode(), file.id));
      this.files.reload();
      this.activities.reload();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }

  // ----- History -----

  /** Sentence of an activity, after the actor's name. */
  protected describe(a: TaskActivity): string {
    switch (a.type) {
      case 'CREATED':
        return 'created the task';
      case 'STATUS_CHANGED':
        return `changed the status from ${a.fromStatus ? TASK_STATUS_META[a.fromStatus].label : '—'} to ${a.toStatus ? TASK_STATUS_META[a.toStatus].label : '—'}`;
      case 'CATEGORY_CHANGED':
        return `changed the category from ${a.fromCategory ?? '—'} to ${a.toCategory ?? '—'}`;
      case 'ESTIMATE_CHANGED':
        return `changed the estimate from ${a.fromMinutes !== null ? formatDuration(a.fromMinutes) : 'none'} to ${a.toMinutes !== null ? formatDuration(a.toMinutes) : 'none'}`;
      case 'RESPONSIBLE_ADDED':
        return `added ${a.user?.displayName ?? 'someone'} as responsible`;
      case 'RESPONSIBLE_REMOVED':
        return `removed ${a.user?.displayName ?? 'someone'} from the responsibles`;
      case 'MOVED':
        return `moved the task from ${a.fromParent ? `${a.fromParent.code} ${a.fromParent.title}` : 'the root'} to ${a.toParent ? `${a.toParent.code} ${a.toParent.title}` : 'the root'}`;
      case 'FILE_UPLOADED':
        return `uploaded ${a.fileName ?? 'a file'}`;
      case 'FILE_DELETED':
        return `removed ${a.fileName ?? 'a file'}`;
    }
  }

  protected activityIcon(a: TaskActivity): string {
    switch (a.type) {
      case 'CREATED':
        return 'fas fa-plus';
      case 'STATUS_CHANGED':
        return 'fas fa-circle-half-stroke';
      case 'CATEGORY_CHANGED':
        return 'fas fa-tag';
      case 'ESTIMATE_CHANGED':
        return 'fas fa-hourglass-half';
      case 'RESPONSIBLE_ADDED':
      case 'RESPONSIBLE_REMOVED':
        return 'fas fa-user';
      case 'MOVED':
        return 'fas fa-up-down-left-right';
      case 'FILE_UPLOADED':
      case 'FILE_DELETED':
        return 'fas fa-paperclip';
    }
  }

  protected readonly durationOf = formatDuration;
  protected readonly timeAgo = timeAgo;
  protected readonly fileIcon = fileIcon;
  protected readonly fileSize = formatFileSize;
}
