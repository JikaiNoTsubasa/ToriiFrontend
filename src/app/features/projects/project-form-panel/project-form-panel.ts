import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { Project, ProjectOptions } from '../../../core/services/project.models';
import { ProjectService } from '../../../core/services/project.service';
import { SidePanelRef } from '../../../shared/side-panel/side-panel.models';

/** Form model; `<select>` values are ids as strings ('' = none). */
interface ProjectForm {
  name: string;
  category: string;
  customer: string;
}

/**
 * Side panel form creating a project of the tenant (project managers), or updating one when
 * `project` is given; the customer is optional and can be changed. Closes the panel with the
 * saved {@link Project}.
 */
@Component({
  selector: 'app-project-form-panel',
  imports: [FormField],
  templateUrl: './project-form-panel.html',
})
export class ProjectFormPanel {
  private readonly service = inject(ProjectService);
  protected readonly ref = inject<SidePanelRef<Project>>(SidePanelRef);

  /** The tenant's customers and categories. */
  readonly options = input.required<ProjectOptions>();
  /** Project to edit; `null` creates a new one. */
  readonly project = input<Project | null>(null);

  protected readonly isEdit = computed(() => this.project() !== null);
  protected readonly saving = signal(false);

  /** Form model, reset whenever the edited project changes ('' = no customer). */
  private readonly model = linkedSignal<ProjectForm>(() => {
    const project = this.project();
    return {
      name: project?.name ?? '',
      category: project ? String(project.category.id) : '',
      customer: project?.customer ? String(project.customer.id) : '',
    };
  });
  protected readonly form = form(this.model, (path) => {
    required(path.name, { message: 'Name is required.' });
    maxLength(path.name, 200, { message: '200 characters maximum.' });
    required(path.category, { message: 'Select a category.' });
  });

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    await submit(this.form, async () => {
      const { name, category, customer } = this.model();
      const categoryId = Number(category);
      const customerId = customer ? Number(customer) : null;
      const project = this.project();
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(
          project
            ? this.service.update(project.code, { name, categoryId, customerId })
            : this.service.create({ name, categoryId, customerId }),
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
