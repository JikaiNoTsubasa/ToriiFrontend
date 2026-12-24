import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { NotificationService } from '../../core/notifications/notification.service';
import {
  INBOUND_EMAIL_STATUS_META,
  INBOUND_EMAIL_STATUSES,
  InboundEmail,
  InboundEmailStatus,
  InboundMailbox,
  MAIL_AUTH_LABELS,
  MAIL_SECURITY_LABELS,
} from '../../core/services/inbound-mailbox.models';
import { InboundMailboxService } from '../../core/services/inbound-mailbox.service';
import { TICKET_PRIORITY_META, TICKET_TYPE_META } from '../../core/services/ticket-classification';
import { TenantService } from '../../core/tenancy/tenant.service';
import { Topbar } from '../../layout/topbar/topbar';
import { formatFileSize, saveBlob } from '../../shared/files/files';
import { Pagination } from '../../shared/pagination/pagination';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { MailboxFormPanel } from './mailbox-form-panel';

/** Page size of the emails (mirror of `InboundMailboxManager.DefaultPageSize`). */
const PAGE_SIZE = 25;

/**
 * An inbound mailbox: settings summary, last read and error, connection test, read now, and the
 * log of the emails read (filter by status, retry a rejected / failed one, download the .eml).
 */
@Component({
  selector: 'app-settings-mailbox-details',
  imports: [Topbar, RouterLink, DatePipe, Pagination],
  template: `
    <app-topbar [heading]="mailbox.value()?.name ?? 'Inbound mailbox'">
      <a class="btn btn--ghost" [routerLink]="tenants.link('settings', 'inbound-mailboxes')"><i class="fa fa-arrow-left"></i> Mailboxes</a>
      @if (mailbox.value()) {
        <button class="btn btn--ghost" type="button" [disabled]="busy()" (click)="test()"><i class="fas fa-plug"></i> Test connection</button>
        <button class="btn btn--ghost" type="button" [disabled]="busy()" (click)="poll()"><i class="fas fa-inbox"></i> Read now</button>
        <button class="btn btn--ghost" type="button" [disabled]="busy()" (click)="openEdit()"><i class="fas fa-pen"></i> Edit</button>
        <button class="btn btn--danger" type="button" [disabled]="busy()" (click)="remove()"><i class="fa fa-trash"></i> Delete</button>
      }
    </app-topbar>

    <div class="page">
      @if (mailbox.value(); as m) {
        @if (m.lastError) {
          <div class="panel mailbox-error">
            <strong><i class="fas fa-triangle-exclamation"></i> Last read failed</strong>
            <p>{{ m.lastError }}</p>
          </div>
        }
        <div class="panel">
          <dl class="detail__meta">
            <div class="detail__meta-item">
              <dt class="text-muted">Status</dt>
              <dd>
                <span class="badge" [class.badge--done]="m.enabled" [class.badge--cancelled]="!m.enabled">{{ m.enabled ? 'Enabled' : 'Disabled' }}</span>
              </dd>
            </div>
            <div class="detail__meta-item"><dt class="text-muted">Server</dt><dd>{{ m.host }}:{{ m.port }} <span class="text-muted">— {{ securityLabels[m.security] }}</span></dd></div>
            <div class="detail__meta-item"><dt class="text-muted">Account</dt><dd>{{ m.username }} <span class="text-muted">— {{ authLabels[m.authMethod] }}</span></dd></div>
            <div class="detail__meta-item">
              <dt class="text-muted">Folders</dt>
              <dd>{{ m.folder }}@if (m.processedFolder) { → {{ m.processedFolder }} }</dd>
            </div>
            <div class="detail__meta-item"><dt class="text-muted">Received by</dt><dd>{{ m.targetParty.name }}</dd></div>
            <div class="detail__meta-item"><dt class="text-muted">Default sender</dt><dd>{{ m.defaultSourceParty?.name ?? 'None (unknown senders rejected)' }}</dd></div>
            <div class="detail__meta-item">
              <dt class="text-muted">New tickets</dt>
              <dd>{{ typeMeta[m.defaultType].label }}, {{ priorityMeta[m.defaultPriority].label }} priority</dd>
            </div>
            <div class="detail__meta-item">
              <dt class="text-muted">Read</dt>
              <dd>
                every {{ m.pollIntervalMinutes }} min
                @if (m.requireSenderAuthentication) { <span class="text-muted">— sender authentication required</span> }
              </dd>
            </div>
            <div class="detail__meta-item"><dt class="text-muted">Last read</dt><dd>{{ m.lastPolledAt ? (m.lastPolledAt | date: 'MMM d, y, HH:mm') : 'Never' }}</dd></div>
            <div class="detail__meta-item"><dt class="text-muted">Last success</dt><dd>{{ m.lastSuccessAt ? (m.lastSuccessAt | date: 'MMM d, y, HH:mm') : 'Never' }}</dd></div>
          </dl>
        </div>

        <div class="panel">
          <div class="panel__head">
            <h2 class="panel__title">Emails read</h2>
            <select [value]="status()" (change)="status.set($any($event.target).value); page.set(1)">
              <option value="">All statuses</option>
              @for (s of statuses; track s) {
                <option [value]="s">{{ statusMeta[s].label }}</option>
              }
            </select>
          </div>
          <table class="table">
            <thead>
              <tr><th>Received</th><th>From</th><th>Subject</th><th>Status</th><th>Ticket</th><th></th></tr>
            </thead>
            <tbody>
              @for (e of emailRows(); track e.id) {
                <tr>
                  <td class="text-muted">{{ e.receivedAt | date: 'MMM d, HH:mm' }}</td>
                  <td>{{ e.fromName ?? e.fromAddress }} @if (e.fromName) { <small class="text-muted">{{ e.fromAddress }}</small> }</td>
                  <td>{{ e.subject }}</td>
                  <td>
                    <span class="badge {{ statusMeta[e.status].className }}" [attr.title]="e.details">{{ statusMeta[e.status].label }}</span>
                    @if (e.details) { <div class="text-muted"><small>{{ e.details }}</small></div> }
                  </td>
                  <td>
                    @if (e.ticketNumber) {
                      <a class="table__link" [routerLink]="tenants.link('tickets', e.ticketNumber)">{{ e.ticketNumber }}</a>
                    } @else {
                      <span class="text-muted">—</span>
                    }
                  </td>
                  <td class="table__actions">
                    @if (e.status === 'REJECTED' || e.status === 'FAILED') {
                      <button class="btn btn--ghost btn--sm" type="button" [disabled]="busy()" (click)="retry(e)"><i class="fas fa-rotate"></i> Retry</button>
                    }
                    @if (e.rawSize) {
                      <button class="btn btn--ghost btn--sm" type="button" [attr.title]="fileSize(e.rawSize)" (click)="download(e)"><i class="fas fa-download"></i> .eml</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td class="table__empty" colspan="6">{{ emails.isLoading() ? 'Loading…' : 'No email read yet.' }}</td></tr>
              }
            </tbody>
          </table>
          <app-pagination [page]="page()" [pageSize]="pageSize" [totalCount]="emailCount()" itemLabel="email" (pageChange)="page.set($event)" />
        </div>
      } @else if (mailbox.isLoading()) {
        <p class="text-muted">Loading…</p>
      } @else {
        <div class="panel empty-state"><p>Not found.</p></div>
      }
    </div>
  `,
})
export class SettingsMailboxDetails {
  private readonly service = inject(InboundMailboxService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);
  private readonly router = inject(Router);
  protected readonly tenants = inject(TenantService);

  /** Route parameter. */
  readonly id = input.required<string>();

  protected readonly securityLabels = MAIL_SECURITY_LABELS;
  protected readonly authLabels = MAIL_AUTH_LABELS;
  protected readonly typeMeta = TICKET_TYPE_META;
  protected readonly priorityMeta = TICKET_PRIORITY_META;
  protected readonly statuses = INBOUND_EMAIL_STATUSES;
  protected readonly statusMeta = INBOUND_EMAIL_STATUS_META;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly fileSize = formatFileSize;

  private readonly mailboxId = computed(() => Number(this.id()) || undefined);
  protected readonly mailbox = this.service.mailbox(this.mailboxId);
  protected readonly status = signal<InboundEmailStatus | ''>('');
  protected readonly page = signal(1);
  protected readonly emails = this.service.emails(() => {
    const id = this.mailboxId();
    return id === undefined ? undefined : { id, status: this.status(), page: this.page() };
  });
  protected readonly emailRows = computed(() => this.emails.value()?.items ?? []);
  protected readonly emailCount = computed(() => this.emails.value()?.totalCount ?? 0);
  protected readonly busy = signal(false);

  protected async test(): Promise<void> {
    const m = this.mailbox.value();
    if (!m) {
      return;
    }
    await this.run(async () => {
      const result = await firstValueFrom(this.service.test(m.id));
      this.notifications.success('Connection OK', `${result.folder}: ${result.messageCount} emails, ${result.unreadCount} unread`);
    });
  }

  protected async poll(): Promise<void> {
    const m = this.mailbox.value();
    if (!m) {
      return;
    }
    await this.run(async () => {
      const r = await firstValueFrom(this.service.poll(m.id));
      if (r.error) {
        this.notifications.error('Read failed', r.error);
      } else {
        this.notifications.success(
          `${r.read} email${r.read === 1 ? '' : 's'} read`,
          `${r.ticketsCreated} ticket(s) created, ${r.repliesAdded} reply(ies), ${r.rejected} rejected, ${r.failed} failed`,
        );
      }
      this.mailbox.reload();
      this.emails.reload();
    });
  }

  protected openEdit(): void {
    const m = this.mailbox.value();
    if (!m) {
      return;
    }
    this.panel
      .open<InboundMailbox>(MailboxFormPanel, { title: 'Edit inbound mailbox', subtitle: m.name, inputs: { mailbox: m }, width: '36rem' })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Mailbox updated', saved.name);
          this.mailbox.set(saved);
        }
      });
  }

  protected async remove(): Promise<void> {
    const m = this.mailbox.value();
    if (!m || !confirm(`Delete the mailbox "${m.name}"? Its tickets are kept.`)) {
      return;
    }
    await this.run(async () => {
      await firstValueFrom(this.service.delete(m.id));
      this.notifications.success('Mailbox deleted', m.name);
      this.router.navigate(this.tenants.link('settings', 'inbound-mailboxes'));
    });
  }

  protected async retry(email: InboundEmail): Promise<void> {
    await this.run(async () => {
      const result = await firstValueFrom(this.service.retry(email.mailboxId, email.id));
      this.notifications.success('Email processed again', INBOUND_EMAIL_STATUS_META[result.status].label);
      this.emails.reload();
    });
  }

  protected download(email: InboundEmail): void {
    this.service.raw(email.mailboxId, email.id).subscribe({
      next: (blob) => saveBlob(blob, `email-${email.id}.eml`),
      error: () => {},
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await action();
    } catch {
      // Error already notified by errorInterceptor.
    } finally {
      this.busy.set(false);
    }
  }
}
