import { Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NotificationService } from '../../../core/notifications/notification.service';
import { TaskCategory } from '../../../core/services/task.models';
import { TaskService } from '../../../core/services/task.service';
import { EditableInputText } from '../../../shared/editable-input-text/editable-input-text';

/**
 * Settings tab of a project: its task categories (add, rename inline, delete when unused and
 * not the last one).
 */
@Component({
  selector: 'app-project-settings',
  imports: [EditableInputText],
  templateUrl: './project-settings.html',
})
export class ProjectSettings {
  private readonly service = inject(TaskService);
  private readonly notifications = inject(NotificationService);

  readonly projectCode = input.required<string>();

  protected readonly categories = this.service.categories(() => this.projectCode());
  protected readonly newName = signal('');
  protected readonly busy = signal(false);

  protected readonly isLast = computed(() => this.categories.value().length <= 1);

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    const name = this.newName().trim();
    if (!name || this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      const created = await firstValueFrom(this.service.createCategory(this.projectCode(), name));
      this.newName.set('');
      this.notifications.success('Category added', created.name);
      this.categories.reload();
    } catch {
      // Error already notified by errorInterceptor (e.g. duplicate name).
    } finally {
      this.busy.set(false);
    }
  }

  protected async rename(category: TaskCategory, name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed || trimmed === category.name) {
      this.categories.reload();
      return;
    }
    try {
      await firstValueFrom(this.service.renameCategory(this.projectCode(), category.id, trimmed));
      this.notifications.success('Category renamed', trimmed);
    } catch {
      // Error already notified by errorInterceptor.
    }
    this.categories.reload();
  }

  protected deleteHint(category: TaskCategory): string | null {
    if (category.taskCount > 0) return 'Used by tasks: move them to another category first.';
    if (this.isLast()) return 'A project needs at least one task category.';
    return null;
  }

  protected async remove(category: TaskCategory): Promise<void> {
    if (!confirm(`Delete the category "${category.name}"?`)) {
      return;
    }
    try {
      await firstValueFrom(this.service.deleteCategory(this.projectCode(), category.id));
      this.notifications.success('Category deleted', category.name);
      this.categories.reload();
    } catch {
      // Error already notified by errorInterceptor.
    }
  }
}
