import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notifications/notification.service';
import { InboundMailbox } from '../../core/services/inbound-mailbox.models';
import { InboundMailboxService } from '../../core/services/inbound-mailbox.service';
import { Topbar } from '../../layout/topbar/topbar';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { timeAgo } from '../../shared/time-ago/time-ago';
import { MailboxFormPanel } from './mailbox-form-panel';

/** Inbound mailboxes of the tenant (R36): emails read over IMAP become tickets. */
@Component({
  selector: 'app-settings-mailboxes',
  imports: [Topbar, RouterLink],
  template: `
    <app-topbar heading="Inbound mailboxes">
      <span class="text-muted">{{ mailboxes.value().length }} mailbox{{ mailboxes.value().length > 1 ? 'es' : '' }}</span>
      <button class="btn" type="button" (click)="openCreate()">+ New mailbox</button>
    </app-topbar>

    <div class="page">
      <p class="text-muted">
        Emails received in these mailboxes become tickets of the chosen team or customer; replies to a ticket's notification
        are added to the ticket.
      </p>
      <div class="panel">
        <table class="table table--clickable">
          <thead>
            <tr><th>Name</th><th>Account</th><th>Received by</th><th>Status</th><th>Last read</th></tr>
          </thead>
          <tbody>
            @for (m of mailboxes.value(); track m.id) {
              <tr [routerLink]="[m.id]" [class.table__row--muted]="!m.enabled">
                <td><a class="table__link" [routerLink]="[m.id]">{{ m.name }}</a></td>
                <td class="text-muted">{{ m.username }} <small>({{ m.host }})</small></td>
                <td>{{ m.targetParty.name }}</td>
                <td>
                  @if (!m.enabled) {
                    <span class="badge badge--cancelled">Disabled</span>
                  } @else if (m.lastError) {
                    <span class="badge badge--hold" [attr.title]="m.lastError">Error</span>
                  } @else {
                    <span class="badge badge--done">OK</span>
                  }
                </td>
                <td class="text-muted">
                  @if (m.lastPolledAt) {
                    {{ timeAgo(m.lastPolledAt) }}
                  } @else {
                    Never
                  }
                </td>
              </tr>
            } @empty {
              <tr><td class="table__empty" colspan="5">{{ mailboxes.isLoading() ? 'Loading…' : 'No mailbox yet.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class SettingsMailboxes {
  private readonly service = inject(InboundMailboxService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);

  protected readonly mailboxes = this.service.mailboxes();
  protected readonly timeAgo = timeAgo;

  protected openCreate(): void {
    this.panel
      .open<InboundMailbox>(MailboxFormPanel, { title: 'New inbound mailbox', width: '36rem' })
      .closed.then((created) => {
        if (created) {
          this.notifications.success('Mailbox created', created.name);
          this.mailboxes.reload();
        }
      });
  }
}
