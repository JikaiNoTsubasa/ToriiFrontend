import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TicketEdge } from '../../core/services/admin-ticket-edge.models';
import { AdminTicketEdgeService } from '../../core/services/admin-ticket-edge.service';
import { PlatformService } from '../../core/services/platform.service';
import { PARTY_KIND_LABELS } from '../../core/tenancy/tenant.models';
import { SidePanelRef } from '../../shared/side-panel/side-panel.models';

/** First page of tenants offered in the pickers (the API caps a page at 100). */
const TENANT_PICKER_SIZE = 100;

/**
 * Side panel creating a cross-tenant edge (super admins): pick the organization then the party
 * (team or customer) on each side; the two organizations must differ. Closes the panel with the
 * created {@link TicketEdge}.
 */
@Component({
  selector: 'app-platform-edge-form-panel',
  template: `
    <form class="side-panel__form" novalidate (submit)="save($event)">
      <div class="side-panel__body">
        <fieldset class="field">
          <span>From</span>
          <select [value]="sourceTenant()" (change)="sourceTenant.set($any($event.target).value); source.set('')">
            <option value="">Select the organization…</option>
            @for (t of tenantChoices(); track t.id) {
              <option [value]="t.id">{{ t.name }}</option>
            }
          </select>
          <select [value]="source()" [disabled]="!sourceTenant()" (change)="source.set($any($event.target).value)">
            <option value="">Select the sender…</option>
            @for (p of sourceParties.value(); track p.id) {
              <option [value]="p.id">{{ p.name }} ({{ kindLabels[p.kind] }})</option>
            }
          </select>
        </fieldset>
        <fieldset class="field">
          <span>To</span>
          <select [value]="targetTenant()" (change)="targetTenant.set($any($event.target).value); target.set('')">
            <option value="">Select the organization…</option>
            @for (t of tenantChoices(); track t.id) {
              @if (String(t.id) !== sourceTenant()) {
                <option [value]="t.id">{{ t.name }}</option>
              }
            }
          </select>
          <select [value]="target()" [disabled]="!targetTenant()" (change)="target.set($any($event.target).value)">
            <option value="">Select the recipient…</option>
            @for (p of targetParties.value(); track p.id) {
              <option [value]="p.id">{{ p.name }} ({{ kindLabels[p.kind] }})</option>
            }
          </select>
        </fieldset>
        <small class="text-muted">The sender may open tickets to the recipient. Add the reverse edge to allow both ways.</small>
      </div>
      <footer class="side-panel__footer">
        <button class="btn btn--ghost" type="button" (click)="ref.close()">Cancel</button>
        <button class="btn" type="submit" [disabled]="!valid() || saving()">{{ saving() ? 'Saving…' : 'Create edge' }}</button>
      </footer>
    </form>
  `,
})
export class PlatformEdgeFormPanel {
  private readonly edges = inject(AdminTicketEdgeService);
  private readonly platform = inject(PlatformService);
  protected readonly ref = inject<SidePanelRef<TicketEdge>>(SidePanelRef);
  protected readonly String = String;
  protected readonly kindLabels = PARTY_KIND_LABELS;

  private readonly tenants = this.platform.tenants(() => ({ search: '', page: 1, pageSize: TENANT_PICKER_SIZE }));
  protected readonly tenantChoices = computed(() => this.tenants.value()?.items ?? []);

  protected readonly sourceTenant = signal('');
  protected readonly targetTenant = signal('');
  protected readonly source = signal('');
  protected readonly target = signal('');
  protected readonly sourceParties = this.platform.parties(() => Number(this.sourceTenant()) || undefined);
  protected readonly targetParties = this.platform.parties(() => Number(this.targetTenant()) || undefined);
  protected readonly saving = signal(false);
  protected readonly valid = computed(
    () => !!this.source() && !!this.target() && this.sourceTenant() !== this.targetTenant(),
  );

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.valid() || this.saving()) {
      return;
    }
    this.saving.set(true);
    try {
      this.ref.close(await firstValueFrom(this.edges.create(Number(this.source()), Number(this.target()), true)));
    } catch {
      // Error already notified by errorInterceptor; the panel stays open.
    } finally {
      this.saving.set(false);
    }
  }
}
