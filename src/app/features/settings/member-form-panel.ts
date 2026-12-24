import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { email, form, FormField, required, submit, validate } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { TenantMember } from '../../core/services/tenant-settings.models';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { ROLE_REQUIRED_FEATURE, TENANT_ROLE_LABELS, TENANT_ROLES, TenantRole } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { SidePanelRef } from '../../shared/side-panel/side-panel.models';

const MIN_PASSWORD_LENGTH = 8;

interface MemberForm {
  email: string;
  displayName: string;
  password: string;
  isActive: boolean;
}

/**
 * Side panel adding a staff member by email (an existing account is linked, an unknown email
 * creates one with the name and initial password given), or editing a member's roles and active
 * state in the organization. A role whose module is off cannot be newly given.
 */
@Component({
  selector: 'app-member-form-panel',
  imports: [FormField],
  template: `
    <form class="side-panel__form" novalidate (submit)="save($event)">
      <div class="side-panel__body">
        @if (!member()) {
          <label class="field">
            <span>Email</span>
            <input type="email" placeholder="name@company.com" [formField]="form.email" />
            @if (form.email().touched() && form.email().errors().length) {
              <small class="field__error">{{ form.email().errors()[0].message }}</small>
            }
          </label>
          <label class="field">
            <span>Display name <small class="text-muted">(new accounts only)</small></span>
            <input type="text" [formField]="form.displayName" />
          </label>
          <label class="field">
            <span>Initial password <small class="text-muted">(new accounts only)</small></span>
            <input type="password" autocomplete="new-password" [formField]="form.password" />
            @if (form.password().touched() && form.password().errors().length) {
              <small class="field__error">{{ form.password().errors()[0].message }}</small>
            }
          </label>
          <small class="text-muted">An existing account is linked as is; an unknown email creates the account (communicate its password yourself).</small>
        } @else {
          <label class="field field--checkbox">
            <input type="checkbox" [formField]="form.isActive" />
            <span>Active in the organization</span>
          </label>
        }

        <fieldset class="field">
          <span>Roles</span>
          @for (role of allRoles; track role) {
            <label class="field--checkbox">
              <input type="checkbox" [checked]="roles().includes(role)" [disabled]="!canGive(role)" (change)="toggle(role)" />
              <span>
                {{ roleLabels[role] }}
                @if (!canGive(role)) {
                  <small class="text-muted">({{ requiredFeature(role) }} module off)</small>
                }
              </span>
            </label>
          }
          <small class="text-muted">Without role: works on the organization's tickets (through its teams) and projects.</small>
        </fieldset>
      </div>
      <footer class="side-panel__footer">
        <button class="btn btn--ghost" type="button" (click)="ref.close()">Cancel</button>
        <button class="btn" type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : member() ? 'Save' : 'Add member' }}
        </button>
      </footer>
    </form>
  `,
})
export class MemberFormPanel {
  private readonly service = inject(TenantSettingsService);
  private readonly tenants = inject(TenantService);
  protected readonly ref = inject<SidePanelRef<TenantMember>>(SidePanelRef);

  /** Member to edit; `null` adds a new one. */
  readonly member = input<TenantMember | null>(null);

  protected readonly allRoles = TENANT_ROLES;
  protected readonly roleLabels = TENANT_ROLE_LABELS;
  protected readonly saving = signal(false);
  protected readonly roles = linkedSignal<TenantRole[]>(() => [...(this.member()?.roles ?? [])]);

  private readonly model = linkedSignal<MemberForm>(() => ({
    email: this.member()?.email ?? '',
    displayName: '',
    password: '',
    isActive: this.member()?.isActive ?? true,
  }));
  protected readonly form = form(this.model, (path) => {
    required(path.email, { message: 'Email is required.', when: () => !this.member() });
    email(path.email, { message: 'Enter a valid email address.' });
    validate(path.password, ({ value }) =>
      value() && value().length < MIN_PASSWORD_LENGTH
        ? { kind: 'minLength', message: `${MIN_PASSWORD_LENGTH} characters minimum.` }
        : undefined,
    );
  });

  protected readonly heldRoles = computed(() => new Set(this.member()?.roles ?? []));

  protected requiredFeature(role: TenantRole): string | undefined {
    return ROLE_REQUIRED_FEATURE[role];
  }

  /** A role already held can be kept; a new one needs its module. */
  protected canGive(role: TenantRole): boolean {
    const feature = ROLE_REQUIRED_FEATURE[role];
    return this.heldRoles().has(role) || !feature || this.tenants.hasFeature(feature);
  }

  protected toggle(role: TenantRole): void {
    this.roles.update((roles) => (roles.includes(role) ? roles.filter((r) => r !== role) : [...roles, role]));
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    await submit(this.form, async () => {
      const { email, displayName, password, isActive } = this.model();
      const member = this.member();
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(
          member
            ? this.service.updateMember(member.id, { isActive, roles: this.roles() })
            : this.service.addMember({
                email: email.trim(),
                displayName: displayName.trim() || null,
                password: password || null,
                roles: this.roles(),
              }),
        );
        this.ref.close(saved);
      } catch {
        // Error already notified by errorInterceptor; the panel stays open.
      } finally {
        this.saving.set(false);
      }
      return undefined;
    });
  }
}
