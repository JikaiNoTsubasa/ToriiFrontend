import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal, Type } from '@angular/core';
import { NotificationService } from '../../core/notifications/notification.service';
import { TicketEdge } from '../../core/services/admin-ticket-edge.models';
import { AdminTicketEdgeService } from '../../core/services/admin-ticket-edge.service';
import { PartyRef } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { Topbar } from '../../layout/topbar/topbar';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { EdgeFormPanel } from './edge-form-panel';

/**
 * Ticket edges (R26). In a tenant (`platform` false): its intra-tenant edges are managed, the
 * cross-tenant ones are listed read-only. On the platform (`platform` true, route data): the
 * cross-tenant edges, created with `formPanel`.
 */
@Component({
  selector: 'app-ticket-edges',
  imports: [Topbar, DatePipe],
  template: `
    <app-topbar [heading]="platform() ? 'Cross-organization edges' : 'Ticket edges'">
      <span class="text-muted">{{ edges.value().length }} edge{{ edges.value().length > 1 ? 's' : '' }} · {{ activeCount() }} active</span>
      <button class="btn" type="button" (click)="openCreate()">+ New edge</button>
    </app-topbar>

    <div class="page">
      <p class="text-muted">
        An edge allows the source party to send tickets to the target party. Edges are directed: add the reverse edge to allow both ways.
        @if (!platform()) {
          Edges with another organization (marked <span class="badge badge--foreign">external</span>) are managed by the platform administrators.
        }
      </p>
      <div class="panel">
        <table class="table">
          <thead>
            <tr><th>From</th><th></th><th>To</th><th>Status</th><th>Updated</th><th></th></tr>
          </thead>
          <tbody>
            @for (edge of edges.value(); track edge.id) {
              <tr [class.table__row--muted]="!edge.isActive">
                <td>{{ label(edge.source) }}</td>
                <td class="table__arrow"><i class="fas fa-arrow-right"></i></td>
                <td>{{ label(edge.target) }}</td>
                <td>
                  <span class="badge" [class.badge--done]="edge.isActive" [class.badge--cancelled]="!edge.isActive">
                    {{ edge.isActive ? 'Active' : 'Disabled' }}
                  </span>
                  @if (edge.isCrossTenant && !platform()) {
                    <span class="badge badge--foreign">external</span>
                  }
                </td>
                <td class="text-muted">{{ edge.updatedAt ?? edge.createdAt | date: 'MMM d, y' }}</td>
                <td class="table__actions">
                  @if (platform() || !edge.isCrossTenant) {
                    <button class="btn btn--ghost btn--sm" type="button" [disabled]="busy()" (click)="toggleActive(edge)">
                      {{ edge.isActive ? 'Disable' : 'Enable' }}
                    </button>
                    <button class="btn btn--ghost btn--sm" type="button" [disabled]="busy()" (click)="remove(edge)">Delete</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td class="table__empty" colspan="6">{{ edges.isLoading() ? 'Loading edges…' : 'No edge yet: nobody can send tickets.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class TicketEdges {
  private readonly service = inject(AdminTicketEdgeService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);
  private readonly tenants = inject(TenantService);

  /** From the route data: cross-tenant edges of the platform. */
  readonly platform = input(false);
  /** From the route data: creation form (defaults to the intra-tenant one). */
  readonly formPanel = input<Type<unknown>>(EdgeFormPanel);

  protected readonly edges = this.service.edges(() => this.platform());
  protected readonly activeCount = computed(() => this.edges.value().filter((e) => e.isActive).length);
  protected readonly busy = signal(false);

  /** Party with its organization when that matters (platform, or an external party). */
  protected label(party: PartyRef): string {
    const foreign = party.tenantId !== this.tenants.current()?.id;
    return this.platform() || foreign ? `${party.name} — ${party.tenantName}` : party.name;
  }

  protected openCreate(): void {
    this.panel.open<TicketEdge>(this.formPanel(), { title: 'New edge' }).closed.then((created) => {
      if (created) {
        this.notifications.success('Edge created', `${created.source.name} → ${created.target.name}`);
        this.edges.reload();
      }
    });
  }

  protected toggleActive(edge: TicketEdge): void {
    this.busy.set(true);
    this.service.setActive(edge.id, !edge.isActive, this.platform()).subscribe({
      next: (saved) => {
        this.busy.set(false);
        this.notifications.success(saved.isActive ? 'Edge enabled' : 'Edge disabled', `${saved.source.name} → ${saved.target.name}`);
        this.edges.reload();
      },
      error: () => this.busy.set(false),
    });
  }

  protected remove(edge: TicketEdge): void {
    if (!confirm(`Delete the edge ${edge.source.name} → ${edge.target.name}? Existing channels are kept.`)) {
      return;
    }
    this.busy.set(true);
    this.service.delete(edge.id, this.platform()).subscribe({
      next: () => {
        this.busy.set(false);
        this.notifications.success('Edge deleted', `${edge.source.name} → ${edge.target.name}`);
        this.edges.reload();
      },
      error: () => this.busy.set(false),
    });
  }
}
