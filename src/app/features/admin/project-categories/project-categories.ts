import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { NotificationService } from '../../../core/notifications/notification.service';
import { ProjectCategory } from '../../../core/services/admin-project-category.models';
import { AdminProjectCategoryService } from '../../../core/services/admin-project-category.service';
import { Topbar } from '../../../layout/topbar/topbar';
import { RadialMenuService } from '../../../shared/radial-menu/radial-menu.service';
import { SidePanelService } from '../../../shared/side-panel/side-panel.service';
import { ProjectCategoryFormPanel } from './project-category-form-panel/project-category-form-panel';

@Component({
  selector: 'app-admin-project-categories',
  imports: [Topbar, DatePipe],
  templateUrl: './project-categories.html',
})
export class AdminProjectCategories {
  private readonly service = inject(AdminProjectCategoryService);
  private readonly notifications = inject(NotificationService);
  private readonly radial = inject(RadialMenuService);
  private readonly panel = inject(SidePanelService);

  protected readonly categories = this.service.categories();

  /** Deletion in progress. */
  protected readonly busy = signal(false);

  // --- Create / edit (side panel) ---
  protected openCreate(): void {
    this.panel
      .open<ProjectCategory>(ProjectCategoryFormPanel, { title: 'New project category' })
      .closed.then((created) => {
        if (created) {
          this.notifications.success('Category created', created.name);
          this.categories.reload();
        }
      });
  }

  protected openEdit(category: ProjectCategory): void {
    this.panel
      .open<ProjectCategory>(ProjectCategoryFormPanel, {
        title: 'Edit project category',
        subtitle: category.name,
        inputs: { category },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Category updated', saved.name);
          this.categories.reload();
        }
      });
  }

  // --- Row actions ---
  protected onContextMenu(event: MouseEvent, category: ProjectCategory): void {
    this.radial.open(event, [
      {
        label: 'Edit',
        icon: 'fas fa-pen',
        run: () => this.openEdit(category),
      },
      {
        label: 'Delete',
        icon: 'fas fa-trash',
        color: '#b00020',
        bg: '#b00020',
        disabled: category.projectCount > 0,
        run: () => this.remove(category),
      },
    ]);
  }

  protected remove(category: ProjectCategory): void {
    if (!confirm(`Delete project category "${category.name}"?`)) {
      return;
    }
    this.busy.set(true);
    this.service.delete(category.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.notifications.success('Category deleted', category.name);
        this.categories.reload();
      },
      // Error already notified by errorInterceptor (e.g. still used by projects).
      error: () => this.busy.set(false),
    });
  }
}
