import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TicketEdge } from '../../core/services/admin-ticket-edge.models';
import { AdminTicketEdgeService } from '../../core/services/admin-ticket-edge.service';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { PARTY_KIND_LABELS } from '../../core/tenancy/tenant.models';
import { SidePanelRef } from '../../shared/side-panel/side-panel.models';

interface PartyChoice {
  id: number;
  label: string;
}

/**
 * Side panel creating an intra-tenant edge: the source party (team or customer) may send tickets
 * to the target party. Edges are directed. Closes the panel with the created {@link TicketEdge}.
 */
@Component({
  selector: 'app-edge-form-panel',
  template: `
    <form class="side-panel__form" novalidate (submit)="save($event)">
      <div class="side-panel__body">
        <label class="field">
          <span>From</span>
          <select [value]="source()" (change)="source.set($any($event.target).value)">
            <option value="">Select the sender…</option>
            @for (p of choices(); track p.id) {
              <option [value]="p.id">{{ p.label }}</option>
            }
          </select>
        </label>
        <label class="field">
          <span>To</span>
          <select [value]="target()" (change)="target.set($any($event.target).value)">
            <option value="">Select the recipient…</option>
            @for (p of choices(); track p.id) {
              @if (String(p.id) !== source()) {
                <option [value]="p.id">{{ p.label }}</option>
              }
            }
          </select>
        </label>
        <small class="text-muted">
          The sender may open tickets to the recipient. Add the reverse edge to allow both ways.
          Edges with another organization are set up by the platform administrators.
        </small>
      </div>
      <footer class="side-panel__footer">
        <button class="btn btn--ghost" type="button" (click)="ref.close()">Cancel</button>
        <button class="btn" type="submit" [disabled]="!valid() || saving()">{{ saving() ? 'Saving…' : 'Create edge' }}</button>
      </footer>
    </form>
  `,
})
export class EdgeFormPanel {
  private readonly service = inject(AdminTicketEdgeService);
  private readonly settings = inject(TenantSettingsService);
  protected readonly ref = inject<SidePanelRef<TicketEdge>>(SidePanelRef);
  protected readonly String = String;

  private readonly teams = this.settings.parties(() => 'TEAM');
  private readonly customers = this.settings.parties(() => 'CUSTOMER');

  protected readonly choices = computed<PartyChoice[]>(() => [
    ...this.teams.value().map((p) => ({ id: p.id, label: `${p.name} (${PARTY_KIND_LABELS.TEAM})` })),
    ...this.customers.value().map((p) => ({ id: p.id, label: `${p.name} (${PARTY_KIND_LABELS.CUSTOMER})` })),
  ]);
  protected readonly source = signal('');
  protected readonly target = signal('');
  protected readonly saving = signal(false);
  protected readonly valid = computed(() => !!this.source() && !!this.target() && this.source() !== this.target());

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.valid() || this.saving()) {
      return;
    }
    this.saving.set(true);
    try {
      this.ref.close(await firstValueFrom(this.service.create(Number(this.source()), Number(this.target()))));
    } catch {
      // Error already notified by errorInterceptor; the panel stays open.
    } finally {
      this.saving.set(false);
    }
  }
}
