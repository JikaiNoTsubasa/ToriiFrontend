import { Component, computed, inject, signal } from '@angular/core';
import { NotificationService } from '../../core/notifications/notification.service';
import { TenantMember } from '../../core/services/tenant-settings.models';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { TENANT_ROLE_LABELS } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { AuthService } from '../../core/auth/auth.service';
import { Topbar } from '../../layout/topbar/topbar';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { MemberFormPanel } from './member-form-panel';

/**
 * Staff members of the tenant (R11–R14): add by email, roles, active state, removal. The API keeps
 * at least one active administrator and refuses to demote / disable / remove yourself.
 */
@Component({
  selector: 'app-settings-members',
  imports: [Topbar],
  template: `
    <app-topbar heading="Members">
      <span class="text-muted">{{ members.value().length }} member{{ members.value().length > 1 ? 's' : '' }}</span>
      <button class="btn" type="button" (click)="openAdd()">+ Add member</button>
    </app-topbar>

    <div class="page">
      <div class="panel">
        <input class="settings-search" type="search" placeholder="Filter by name or email" [value]="filter()" (input)="filter.set($any($event.target).value)" />
        <table class="table">
          <thead>
            <tr><th>Name</th><th>Email</th><th>Roles</th><th>Teams</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            @for (member of visible(); track member.id) {
              <tr>
                <td>
                  <span class="user-chip">
                    <img class="user-chip__avatar" [src]="member.user.avatarUrl" alt="" />
                    <span class="user-chip__text">{{ member.user.displayName }}</span>
                  </span>
                </td>
                <td class="text-muted">{{ member.email }}</td>
                <td>
                  @for (role of member.roles; track role) {
                    <span class="badge badge--new">{{ roleLabels[role] }}</span>
                  } @empty {
                    <span class="text-muted">—</span>
                  }
                </td>
                <td class="text-muted">{{ teamNames(member) }}</td>
                <td>
                  @if (member.isActive) {
                    <span class="badge badge--done">Active</span>
                  } @else {
                    <span class="badge badge--cancelled">Disabled</span>
                  }
                </td>
                <td class="table__actions">
                  <button class="btn btn--ghost btn--sm" type="button" (click)="openEdit(member)"><i class="fas fa-pen"></i> Edit</button>
                  @if (member.user.id !== me()?.id) {
                    <button class="btn btn--ghost btn--sm" type="button" [disabled]="busy()" (click)="remove(member)"><i class="fas fa-user-minus"></i> Remove</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td class="table__empty" colspan="6">{{ members.isLoading() ? 'Loading…' : 'No member.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class SettingsMembers {
  private readonly service = inject(TenantSettingsService);
  private readonly tenants = inject(TenantService);
  private readonly notifications = inject(NotificationService);
  private readonly panel = inject(SidePanelService);

  protected readonly me = inject(AuthService).user;
  protected readonly members = this.service.members();
  protected readonly roleLabels = TENANT_ROLE_LABELS;
  protected readonly filter = signal('');
  protected readonly busy = signal(false);

  protected readonly visible = computed(() => {
    const filter = this.filter().trim().toLowerCase();
    return this.members
      .value()
      .filter((m) => !filter || m.user.displayName.toLowerCase().includes(filter) || m.email.toLowerCase().includes(filter));
  });

  protected teamNames(member: TenantMember): string {
    return member.teams.map((t) => t.name).join(', ') || '—';
  }

  protected openAdd(): void {
    this.panel.open<TenantMember>(MemberFormPanel, { title: 'Add a member' }).closed.then((added) => {
      if (added) {
        this.notifications.success('Member added', added.user.displayName);
        this.members.reload();
      }
    });
  }

  protected openEdit(member: TenantMember): void {
    this.panel
      .open<TenantMember>(MemberFormPanel, { title: 'Edit member', subtitle: member.user.displayName, inputs: { member } })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Member updated', saved.user.displayName);
          this.members.reload();
          // Own roles may have changed: refresh the menu.
          if (saved.user.id === this.me()?.id) {
            this.tenants.reload().subscribe({ error: () => {} });
          }
        }
      });
  }

  protected remove(member: TenantMember): void {
    if (!confirm(`Remove ${member.user.displayName} from the organization? Their account and other organizations are kept.`)) {
      return;
    }
    this.busy.set(true);
    this.service.removeMember(member.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.notifications.success('Member removed', member.user.displayName);
        this.members.reload();
      },
      error: () => this.busy.set(false),
    });
  }
}
