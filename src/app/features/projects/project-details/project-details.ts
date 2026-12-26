import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ClipboardService } from '../../../core/clipboard/clipboard.service';
import { NotificationService } from '../../../core/notifications/notification.service';
import { Project } from '../../../core/services/project.models';
import { ProjectService } from '../../../core/services/project.service';
import { TenantService } from '../../../core/tenancy/tenant.service';
import { Topbar } from '../../../layout/topbar/topbar';
import { SidePanelService } from '../../../shared/side-panel/side-panel.service';
import { ProjectFormPanel } from '../project-form-panel/project-form-panel';
import { ProjectSettings } from '../project-settings/project-settings';
import { ProjectTasks } from '../tasks/project-tasks';

@Component({
  selector: 'app-project-details',
  imports: [Topbar, RouterLink, DatePipe, ProjectTasks, ProjectSettings],
  templateUrl: './project-details.html',
})
export class ProjectDetails {
  private readonly service = inject(ProjectService);
  private readonly clipboard = inject(ClipboardService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);
  private readonly router = inject(Router);
  protected readonly tenants = inject(TenantService);
  /** Editing and deleting the project is for project managers (R32). */
  protected readonly canManage = computed(() => this.tenants.hasRole('PROJECT_MANAGER'));

  /** `:code` route parameter (withComponentInputBinding). */
  readonly code = input.required<string>();

  protected readonly project = this.service.project(() => this.code());
  /** Choices of the edit form (categories). */
  private readonly options = this.service.options();

  /** Section shown under the project's details. */
  protected readonly tab = signal<'TASKS' | 'SETTINGS'>('TASKS');

  /** Deletion in progress. */
  protected readonly busy = signal(false);

  /** Opens the edit side panel; the saved project replaces the local value. */
  protected openEdit(): void {
    const project = this.project.value();
    if (!project) {
      return;
    }
    this.panel
      .open<Project>(ProjectFormPanel, {
        title: 'Edit project',
        subtitle: `${project.code} — ${project.name}`,
        inputs: { options: this.options.value(), project },
      })
      .closed.then((saved) => {
        if (saved) {
          this.project.set(saved);
          this.notifications.success('Project updated', saved.code);
        }
      });
  }

  protected copyCode(code: string): void {
    this.clipboard.copy(code, { successTitle: 'Code copied', successDetail: code });
  }

  protected remove(): void {
    const project = this.project.value();
    if (!project || !confirm(`Delete project ${project.code} "${project.name}"?`)) {
      return;
    }
    this.busy.set(true);
    this.service.delete(project.code).subscribe({
      next: () => {
        this.notifications.success('Project deleted', project.code);
        this.router.navigate(this.tenants.link('projects'));
      },
      // Error already notified by errorInterceptor.
      error: () => this.busy.set(false),
    });
  }
}
