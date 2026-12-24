import { DatePipe, JsonPipe } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { PlatformService } from '../../core/services/platform.service';

/** Side panel showing one audit entry: who, where, what, the request and the changes (JSON). */
@Component({
  selector: 'app-audit-log-detail-panel',
  imports: [DatePipe, JsonPipe],
  template: `
    <div class="side-panel__body">
      @if (entry.value(); as e) {
        <dl class="detail__meta">
          <div class="detail__meta-item"><dt class="text-muted">When</dt><dd>{{ e.occurredAt | date: 'MMM d, y, HH:mm:ss' }}</dd></div>
          <div class="detail__meta-item">
            <dt class="text-muted">Who</dt>
            <dd>
              {{ e.actorName ?? 'System' }}
              @if (e.actorEmail) { <span class="text-muted">— {{ e.actorEmail }}</span> }
              @if (e.isSuperAdminActor) { <span class="badge badge--foreign">super admin</span> }
            </dd>
          </div>
          <div class="detail__meta-item"><dt class="text-muted">Organization</dt><dd>{{ e.tenantSlug ?? '—' }}</dd></div>
          <div class="detail__meta-item"><dt class="text-muted">Action</dt><dd><span class="badge">{{ e.action }}</span> <span class="text-muted">({{ e.source }})</span></dd></div>
          <div class="detail__meta-item">
            <dt class="text-muted">Entity</dt>
            <dd>{{ e.entityType ?? '—' }} @if (e.entityId) { <span class="table__code">#{{ e.entityId }}</span> } {{ e.entityLabel ?? '' }}</dd>
          </div>
          @if (e.path) {
            <div class="detail__meta-item"><dt class="text-muted">Request</dt><dd class="table__code">{{ e.httpMethod }} {{ e.path }}</dd></div>
          }
          @if (e.ipAddress) {
            <div class="detail__meta-item"><dt class="text-muted">IP address</dt><dd>{{ e.ipAddress }}</dd></div>
          }
          @if (e.userAgent) {
            <div class="detail__meta-item"><dt class="text-muted">User agent</dt><dd class="text-muted">{{ e.userAgent }}</dd></div>
          }
          @if (e.traceId) {
            <div class="detail__meta-item"><dt class="text-muted">Trace id</dt><dd class="table__code">{{ e.traceId }}</dd></div>
          }
        </dl>
        @if (e.changes) {
          <h3 class="panel__title">Changes</h3>
          <pre class="audit-changes">{{ e.changes | json }}</pre>
        }
      } @else if (entry.isLoading()) {
        <p class="text-muted">Loading…</p>
      }
    </div>
  `,
})
export class AuditLogDetailPanel {
  private readonly service = inject(PlatformService);

  readonly id = input.required<number>();

  protected readonly entry = rxResource({ params: () => this.id(), stream: ({ params }) => this.service.auditLog(params) });
}
