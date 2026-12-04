import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { ProjectCategory } from '../../../../core/services/admin-project-category.models';
import { AdminProjectCategoryService } from '../../../../core/services/admin-project-category.service';
import { SidePanelRef } from '../../../../shared/side-panel/side-panel.models';

/**
 * Side panel form creating a project category, or renaming one when `category` is given.
 * Closes the panel with the saved {@link ProjectCategory}.
 */
@Component({
  selector: 'app-project-category-form-panel',
  imports: [FormField],
  templateUrl: './project-category-form-panel.html',
})
export class ProjectCategoryFormPanel {
  private readonly service = inject(AdminProjectCategoryService);
  protected readonly ref = inject<SidePanelRef<ProjectCategory>>(SidePanelRef);

  /** Category to edit; `null` creates a new one. */
  readonly category = input<ProjectCategory | null>(null);

  protected readonly isEdit = computed(() => this.category() !== null);
  protected readonly saving = signal(false);

  /** Form model, reset whenever the edited category changes. */
  private readonly model = linkedSignal(() => ({ name: this.category()?.name ?? '' }));
  protected readonly form = form(this.model, (path) => {
    required(path.name, { message: 'Name is required.' });
    maxLength(path.name, 128, { message: '128 characters maximum.' });
  });

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    await submit(this.form, async () => {
      const name = this.model().name;
      const category = this.category();
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(
          category ? this.service.rename(category.id, name) : this.service.create(name),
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
