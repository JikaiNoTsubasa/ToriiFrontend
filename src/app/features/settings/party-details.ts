import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { email, form, FormField, required, submit, validate } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { NotificationService } from '../../core/notifications/notification.service';
import { PARTY_LABELS, PARTY_SEGMENTS, PartyMember } from '../../core/services/tenant-settings.models';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { PartyKind } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { Topbar } from '../../layout/topbar/topbar';

const MIN_PASSWORD_LENGTH = 8;

/**
 * A team or customer of the tenant with its members. A team takes active staff members (picked
 * from the organization's members); a customer takes portal users by email — an unknown email
 * creates the account with the given name and initial password.
 */
@Component({
  selector: 'app-settings-party-details',
  imports: [Topbar, RouterLink, DatePipe, FormField],
  template: `
    <app-topbar [heading]="party.value()?.name ?? labels().one">
      <a class="btn btn--ghost" [routerLink]="tenants.link('settings', segment())"><i class="fa fa-arrow-left"></i> {{ labels().many }}</a>
    </app-topbar>

    <div class="page">
      @if (party.value(); as p) {
        <div class="panel">
          <h2 class="panel__title">Members</h2>
          <table class="table">
            <thead>
              <tr><th>Name</th><th>Email</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              @for (member of p.members; track member.user.id) {
                <tr>
                  <td>
                    <span class="user-chip">
                      <img class="user-chip__avatar" [src]="member.user.avatarUrl" alt="" />
                      <span class="user-chip__text">{{ member.user.displayName }}</span>
                    </span>
                  </td>
                  <td class="text-muted">{{ member.email }}</td>
                  <td>
                    @if (member.isActive) {
                      <span class="badge badge--done">Active</span>
                    } @else {
                      <span class="badge badge--cancelled">Disabled account</span>
                    }
                  </td>
                  <td class="table__actions">
                    <button class="btn btn--ghost btn--sm" type="button" [disabled]="busy()" (click)="removeMember(member)">
                      <i class="fas fa-user-minus"></i> Remove
                    </button>
                  </td>
                </tr>
              } @empty {
                <tr><td class="table__empty" colspan="4">No member yet.</td></tr>
              }
            </tbody>
          </table>
        </div>

        <div class="panel">
          <h2 class="panel__title">Add a member</h2>
          @if (kind() === 'TEAM') {
            <div class="settings-inline">
              <select class="settings-inline__grow" [value]="''" (change)="pickedStaff.set($any($event.target).value)">
                <option value="">Select a member of the organization…</option>
                @for (m of availableStaff(); track m.user.id) {
                  <option [value]="m.user.id">{{ m.user.displayName }} — {{ m.email }}</option>
                }
              </select>
              <button class="btn" type="button" [disabled]="!pickedStaff() || busy()" (click)="addStaff()">Add</button>
            </div>
            <small class="text-muted">Only active members of the organization can join a team (Settings › Members).</small>
          } @else {
            <form class="settings-form" novalidate (submit)="addPortalUser($event)">
              <label class="field">
                <span>Email</span>
                <input type="email" [formField]="portalForm.email" placeholder="name@company.com" />
                @if (portalForm.email().touched() && portalForm.email().errors().length) {
                  <small class="field__error">{{ portalForm.email().errors()[0].message }}</small>
                }
              </label>
              <label class="field">
                <span>Display name <small class="text-muted">(new accounts only)</small></span>
                <input type="text" [formField]="portalForm.displayName" />
              </label>
              <label class="field">
                <span>Initial password <small class="text-muted">(new accounts only, {{ minPassword }} characters min.)</small></span>
                <input type="password" autocomplete="new-password" [formField]="portalForm.password" />
                @if (portalForm.password().touched() && portalForm.password().errors().length) {
                  <small class="field__error">{{ portalForm.password().errors()[0].message }}</small>
                }
              </label>
              <small class="text-muted">An existing account is linked as is; an unknown email creates the account (communicate its password yourself).</small>
              <div><button class="btn" type="submit" [disabled]="busy()">Add portal user</button></div>
            </form>
          }
        </div>

        <p class="text-muted">Created {{ p.createdAt | date: 'MMM d, y' }}</p>
      } @else if (party.isLoading()) {
        <p class="text-muted">Loading…</p>
      } @else {
        <div class="panel empty-state"><p>Not found.</p></div>
      }
    </div>
  `,
})
export class SettingsPartyDetails {
  private readonly service = inject(TenantSettingsService);
  private readonly notifications = inject(NotificationService);
  protected readonly tenants = inject(TenantService);

  /** From the route data. */
  readonly kind = input.required<PartyKind>();
  /** Route parameter. */
  readonly id = input.required<string>();

  protected readonly labels = computed(() => PARTY_LABELS[this.kind()]);
  protected readonly segment = computed(() => PARTY_SEGMENTS[this.kind()]);
  protected readonly party = this.service.party(() => this.kind(), () => Number(this.id()) || undefined);
  /** Staff members, to pick team members from (loaded for teams only). */
  private readonly staff = this.service.members();
  protected readonly busy = signal(false);
  protected readonly pickedStaff = signal('');
  protected readonly minPassword = MIN_PASSWORD_LENGTH;

  /** Active staff members not in the team yet. */
  protected readonly availableStaff = computed(() => {
    const inParty = new Set((this.party.value()?.members ?? []).map((m) => m.user.id));
    return this.staff.value().filter((m) => m.isActive && !inParty.has(m.user.id));
  });

  private readonly portalModel = linkedSignal(() => {
    this.party.value();
    return { email: '', displayName: '', password: '' };
  });
  protected readonly portalForm = form(this.portalModel, (path) => {
    required(path.email, { message: 'Email is required.' });
    email(path.email, { message: 'Enter a valid email address.' });
    validate(path.password, ({ value }) =>
      value() && value().length < MIN_PASSWORD_LENGTH
        ? { kind: 'minLength', message: `${MIN_PASSWORD_LENGTH} characters minimum.` }
        : undefined,
    );
  });

  protected async addStaff(): Promise<void> {
    const userId = Number(this.pickedStaff());
    const party = this.party.value();
    if (!userId || !party) {
      return;
    }
    await this.run(async () => {
      this.party.set(await firstValueFrom(this.service.addTeamMember(party.id, userId)));
      this.pickedStaff.set('');
      this.notifications.success('Member added', party.name);
    });
  }

  protected async addPortalUser(event: Event): Promise<void> {
    event.preventDefault();
    const party = this.party.value();
    if (!party) {
      return;
    }
    await submit(this.portalForm, async () => {
      const { email, displayName, password } = this.portalModel();
      await this.run(async () => {
        this.party.set(
          await firstValueFrom(
            this.service.addCustomerMember(party.id, {
              email: email.trim(),
              displayName: displayName.trim() || null,
              password: password || null,
            }),
          ),
        );
        this.notifications.success('Portal user added', email);
      });
      return undefined;
    });
  }

  protected async removeMember(member: PartyMember): Promise<void> {
    const party = this.party.value();
    if (!party || !confirm(`Remove ${member.user.displayName} from ${party.name}?`)) {
      return;
    }
    await this.run(async () => {
      this.party.set(await firstValueFrom(this.service.removePartyMember(this.kind(), party.id, member.user.id)));
      this.notifications.success('Member removed', member.user.displayName);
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
