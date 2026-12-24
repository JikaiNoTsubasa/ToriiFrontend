import { Component, inject, input, linkedSignal } from '@angular/core';
import { TicketTaskProject } from '../../../../core/services/task.models';
import { TaskService } from '../../../../core/services/task.service';
import { TaskFormPanel } from '../task-form-panel/task-form-panel';

/**
 * Side panel creating the task of a ticket: pick one of the projects of the tenant (one live task
 * per ticket and tenant), then fill the task form, prefilled with the ticket's title. The embedded
 * {@link TaskFormPanel} closes the panel with the saved task.
 */
@Component({
  selector: 'app-ticket-task-panel',
  imports: [TaskFormPanel],
  templateUrl: './ticket-task-panel.html',
})
export class TicketTaskPanel {
  private readonly service = inject(TaskService);

  readonly projects = input.required<readonly TicketTaskProject[]>();
  readonly ticketNumber = input.required<string>();
  readonly ticketTitle = input.required<string>();

  /** Chosen project; preselected when there is only one. */
  protected readonly projectCode = linkedSignal(() =>
    this.projects().length === 1 ? this.projects()[0].code : '',
  );

  protected readonly categories = this.service.categories(() => this.projectCode() || undefined);
  protected readonly members = this.service.members(() => this.projectCode() || undefined);
  protected readonly folders = this.service.folders(() => this.projectCode() || undefined);
}
