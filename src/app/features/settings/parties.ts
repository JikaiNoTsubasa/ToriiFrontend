import { DatePipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notifications/notification.service';
import { PARTY_LABELS, PartyDetail, PartyListItem } from '../../core/services/tenant-settings.models';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { PartyKind } from '../../core/tenancy/tenant.models';
import { Topbar } from '../../layout/topbar/topbar';
import { RadialMenuService } from '../../shared/radial-menu/radial-menu.service';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { PartyFormPanel } from './party-form-panel';

/**
 * Teams or customers of the tenant (`kind` from the route data): list, create, rename, delete
 * (refused by the API while an edge uses the party, or for the last team).
 */
@Component({
  selector: 'app-settings-parties',
  imports: [Topbar, RouterLink, DatePipe],
  template: `
    <app-topbar [heading]="labels().many">
      <span class="text-muted">{{ parties.value().length }} {{ labels().many.toLowerCase() }}</span>
      <button class="btn" type="button" (click)="openCreate()">+ New {{ labels().one.toLowerCase() }}</button>
    </app-topbar>

    <div class="page">
      <p class="text-muted">
        @if (kind() === 'TEAM') {
          Internal teams of the organization: their members (staff members) see and answer the tickets sent to the team.
        } @else {
          Customers of the organization (its portal): their members are portal users who only see their own tickets.
        }
      </p>
      <div class="panel">
        <table class="table table--clickable">
          <thead>
            <tr>
              <th>Name</th>
              <th class="table__num">Members</th>
              <th>Created</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (party of parties.value(); track party.id) {
              <tr [routerLink]="[party.id]" (contextmenu)="onContextMenu($event, party)">
                <td><a class="table__link" [routerLink]="[party.id]">{{ party.name }}</a></td>
                <td class="table__num">{{ party.memberCount }}</td>
                <td class="text-muted">{{ party.createdAt | date: 'MMM d, y' }}</td>
                <td class="table__actions">
                  <button class="btn btn--ghost btn--sm" type="button" (click)="$event.stopPropagation(); openEdit(party)">
                    <i class="fas fa-pen"></i> Rename
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td class="table__empty" colspan="4">
                  {{ parties.isLoading() ? 'Loading…' : 'Nothing yet.' }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class SettingsParties {
  private readonly service = inject(TenantSettingsService);
  private readonly notifications = inject(NotificationService);
  private readonly radial = inject(RadialMenuService);
  private readonly panel = inject(SidePanelService);
  private readonly router = inject(Router);

  /** From the route data. */
  readonly kind = input.required<PartyKind>();

  protected readonly labels = computed(() => PARTY_LABELS[this.kind()]);
  protected readonly parties = this.service.parties(() => this.kind());

  protected openCreate(): void {
    this.panel
      .open<PartyDetail>(PartyFormPanel, { title: `New ${this.labels().one.toLowerCase()}`, inputs: { kind: this.kind() } })
      .closed.then((created) => {
        if (created) {
          this.notifications.success(`${this.labels().one} created`, created.name);
          this.parties.reload();
        }
      });
  }

  protected openEdit(party: PartyListItem): void {
    this.panel
      .open<PartyDetail>(PartyFormPanel, {
        title: `Rename ${this.labels().one.toLowerCase()}`,
        subtitle: party.name,
        inputs: { kind: this.kind(), party },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success(`${this.labels().one} renamed`, saved.name);
          this.parties.reload();
        }
      });
  }

  protected onContextMenu(event: MouseEvent, party: PartyListItem): void {
    this.radial.open(event, [
      { label: 'Open', icon: 'fas fa-arrow-right', run: () => this.router.navigate([this.router.url, party.id]) },
      { label: 'Rename', icon: 'fas fa-pen', run: () => this.openEdit(party) },
      { label: 'Delete', icon: 'fas fa-trash', color: '#b00020', bg: '#b00020', run: () => this.remove(party) },
    ]);
  }

  private remove(party: PartyListItem): void {
    if (!confirm(`Delete ${this.labels().one.toLowerCase()} "${party.name}"?`)) {
      return;
    }
    this.service.deleteParty(this.kind(), party.id).subscribe({
      next: () => {
        this.notifications.success(`${this.labels().one} deleted`, party.name);
        this.parties.reload();
      },
      error: () => {},
    });
  }
}
