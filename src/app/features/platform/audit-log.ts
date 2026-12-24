import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal, WritableSignal } from '@angular/core';
import { NotificationService } from '../../core/notifications/notification.service';
import { AUDIT_ACTIONS, AUDIT_SOURCES, AuditAction, AuditLogItem, AuditLogQuery, AuditSource } from '../../core/services/platform.models';
import { PlatformService } from '../../core/services/platform.service';
import { Topbar } from '../../layout/topbar/topbar';
import { saveBlob } from '../../shared/files/files';
import { Pagination } from '../../shared/pagination/pagination';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { AuditLogDetailPanel } from './audit-log-detail-panel';

/** Page size of the audit log (mirror of `AuditLogManager.DefaultPageSize`). */
const PAGE_SIZE = 50;

/**
 * Audit log of the platform (R43–R49, super admins only, read-only): filters by period,
 * organization, action, source and free text; entry details in a side panel; CSV export.
 */
@Component({
  selector: 'app-platform-audit-log',
  imports: [Topbar, DatePipe, Pagination],
  template: `
    <app-topbar heading="Audit log">
      <span class="text-muted">{{ totalCount() }} entr{{ totalCount() > 1 ? 'ies' : 'y' }}</span>
      <button class="btn btn--ghost" type="button" [disabled]="logs.isLoading()" (click)="logs.reload()"><i class="fas fa-rotate"></i> Refresh</button>
      <button class="btn btn--ghost" type="button" [disabled]="exporting()" (click)="export()"><i class="fas fa-download"></i> Export CSV</button>
    </app-topbar>

    <div class="page">
      <div class="panel">
        <div class="audit-filters">
          <label class="field"><span>From</span><input type="date" [value]="from()" (change)="set(from, $any($event.target).value)" /></label>
          <label class="field"><span>To</span><input type="date" [value]="to()" (change)="set(to, $any($event.target).value)" /></label>
          <label class="field">
            <span>Organization</span>
            <select [value]="tenantId()" (change)="set(tenantId, $any($event.target).value)">
              <option value="">All</option>
              @for (t of tenantChoices(); track t.id) {
                <option [value]="t.id">{{ t.name }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span>Action</span>
            <select [value]="action()" (change)="set(action, $any($event.target).value)">
              <option value="">All</option>
              @for (a of actions; track a) {
                <option [value]="a">{{ a }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span>Source</span>
            <select [value]="source()" (change)="set(source, $any($event.target).value)">
              <option value="">All</option>
              @for (s of sources; track s) {
                <option [value]="s">{{ s }}</option>
              }
            </select>
          </label>
          <label class="field audit-filters__search">
            <span>Search</span>
            <input type="search" placeholder="Actor, entity, path…" [value]="search()" (change)="set(search, $any($event.target).value)" />
          </label>
        </div>

        <table class="table table--clickable">
          <thead>
            <tr><th>When</th><th>Who</th><th>Organization</th><th>Action</th><th>Entity</th><th>Request</th></tr>
          </thead>
          <tbody>
            @for (entry of rows(); track entry.id) {
              <tr (click)="openDetail(entry)">
                <td class="text-muted">{{ entry.occurredAt | date: 'MMM d, HH:mm:ss' }}</td>
                <td>
                  {{ entry.actorName ?? 'System' }}
                  @if (entry.isSuperAdminActor) { <span class="badge badge--foreign">SA</span> }
                </td>
                <td class="table__code">{{ entry.tenantSlug ?? '—' }}</td>
                <td><span class="badge">{{ entry.action }}</span></td>
                <td>{{ entry.entityType ?? '' }} <span class="text-muted">{{ entry.entityLabel ?? entry.entityId ?? '' }}</span></td>
                <td class="text-muted table__code">{{ entry.httpMethod ?? entry.source }} {{ entry.path ?? '' }}</td>
              </tr>
            } @empty {
              <tr><td class="table__empty" colspan="6">{{ logs.isLoading() ? 'Loading…' : 'No entry matches.' }}</td></tr>
            }
          </tbody>
        </table>
        <app-pagination [page]="page()" [pageSize]="pageSize" [totalCount]="totalCount()" itemLabel="entry" (pageChange)="page.set($event)" />
      </div>
    </div>
  `,
})
export class PlatformAuditLog {
  private readonly service = inject(PlatformService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);

  protected readonly actions = AUDIT_ACTIONS;
  protected readonly sources = AUDIT_SOURCES;
  protected readonly pageSize = PAGE_SIZE;

  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly tenantId = signal('');
  protected readonly action = signal('');
  protected readonly source = signal('');
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly exporting = signal(false);

  private readonly tenants = this.service.tenants(() => ({ search: '', page: 1, pageSize: 100 }));
  protected readonly tenantChoices = computed(() => this.tenants.value()?.items ?? []);

  /** Filters as sent to the API; dates cover whole days (UTC). */
  private readonly query = computed<AuditLogQuery>(() => ({
    from: this.from() ? `${this.from()}T00:00:00Z` : undefined,
    to: this.to() ? `${this.to()}T23:59:59.999Z` : undefined,
    tenantId: Number(this.tenantId()) || undefined,
    action: (this.action() || undefined) as AuditAction | undefined,
    source: (this.source() || undefined) as AuditSource | undefined,
    search: this.search().trim() || undefined,
  }));
  protected readonly logs = this.service.auditLogs(() => ({ ...this.query(), page: this.page() }));
  protected readonly rows = computed(() => this.logs.value()?.items ?? []);
  protected readonly totalCount = computed(() => this.logs.value()?.totalCount ?? 0);

  /** Sets a filter and goes back to the first page. */
  protected set(filter: WritableSignal<string>, value: string): void {
    filter.set(value);
    this.page.set(1);
  }

  protected openDetail(entry: AuditLogItem): void {
    this.panel.open(AuditLogDetailPanel, {
      title: `${entry.action} ${entry.entityType ?? ''}`.trim(),
      subtitle: `#${entry.id}`,
      inputs: { id: entry.id },
      width: '40rem',
    });
  }

  protected export(): void {
    this.exporting.set(true);
    this.service.exportAuditLogs(this.query()).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        saveBlob(blob, `torii-audit-${new Date().toISOString().slice(0, 10)}.csv`);
        this.notifications.success('Audit log exported', 'CSV downloaded');
      },
      error: () => this.exporting.set(false),
    });
  }
}
