import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { TaskFolder } from '../../../../core/services/task.models';
import { TaskService } from '../../../../core/services/task.service';
import { SidePanelRef } from '../../../../shared/side-panel/side-panel.models';

/**
 * Side panel creating a folder (in `parentId`, `null` = top level) or renaming `folder`.
 * Closes the panel with the saved {@link TaskFolder}.
 */
@Component({
  selector: 'app-folder-form-panel',
  imports: [FormField],
  templateUrl: './folder-form-panel.html',
})
export class FolderFormPanel {
  private readonly service = inject(TaskService);
  protected readonly ref = inject<SidePanelRef<TaskFolder>>(SidePanelRef);

  readonly projectCode = input.required<string>();
  /** Folder to rename; `null` creates one. */
  readonly folder = input<TaskFolder | null>(null);
  /** Parent of a new folder (`null` = top level). */
  readonly parentId = input<number | null>(null);
  /** Path of the parent, shown as a hint. */
  readonly parentPath = input<string | null>(null);

  protected readonly isEdit = computed(() => this.folder() !== null);
  protected readonly saving = signal(false);

  private readonly model = linkedSignal(() => ({ name: this.folder()?.name ?? '' }));
  protected readonly form = form(this.model, (path) => {
    required(path.name, { message: 'Name is required.' });
    maxLength(path.name, 100, { message: '100 characters maximum.' });
  });

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    await submit(this.form, async () => {
      const name = this.model().name.trim();
      const folder = this.folder();
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(
          folder
            ? this.service.renameFolder(this.projectCode(), folder.id, name)
            : this.service.createFolder(this.projectCode(), name, this.parentId()),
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
