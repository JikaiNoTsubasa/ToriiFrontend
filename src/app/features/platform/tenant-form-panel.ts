import { Component, inject, input, linkedSignal, signal } from '@angular/core';
import { email, form, FormField, maxLength, pattern, required, submit, validate } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { PlatformTenant } from '../../core/services/platform.models';
import { PlatformService } from '../../core/services/platform.service';
import { Feature, FEATURE_LABELS, FEATURES } from '../../core/tenancy/tenant.models';
import { SidePanelRef } from '../../shared/side-panel/side-panel.models';

const MIN_PASSWORD_LENGTH = 8;

interface TenantForm {
  name: string;
  slug: string;
  isActive: boolean;
  adminEmail: string;
  adminName: string;
  adminPassword: string;
}

/**
 * Side panel creating a tenant (name, slug, modules, optional first administrator — an unknown
 * email creates the account), or editing one (name, active state, modules; the slug is fixed).
 * Closes the panel with the saved {@link PlatformTenant}.
 */
@Component({
  selector: 'app-tenant-form-panel',
  imports: [FormField],
  template: `
    <form class="side-panel__form" novalidate (submit)="save($event)">
      <div class="side-panel__body">
        <label class="field">
          <span>Name</span>
          <input type="text" placeholder="Organization name" [formField]="form.name" />
          @if (form.name().touched() && form.name().errors().length) {
            <small class="field__error">{{ form.name().errors()[0].message }}</small>
          }
        </label>
        @if (!tenant()) {
          <label class="field">
            <span>Identifier <small class="text-muted">(URL: /t/identifier, cannot change)</small></span>
            <input type="text" placeholder="acme" [formField]="form.slug" />
            @if (form.slug().touched() && form.slug().errors().length) {
              <small class="field__error">{{ form.slug().errors()[0].message }}</small>
            }
          </label>
        } @else {
          <label class="field field--checkbox">
            <input type="checkbox" [formField]="form.isActive" />
            <span>Active <small class="text-muted">(a disabled organization is unreachable for its members)</small></span>
          </label>
        }

        <fieldset class="field">
          <span>Modules</span>
          @for (feature of allFeatures; track feature) {
            <label class="field--checkbox">
              <input type="checkbox" [checked]="features().includes(feature)" (change)="toggle(feature)" />
              <span>{{ featureLabels[feature] }}</span>
            </label>
          }
          @if (tenant()) {
            <small class="text-muted">Switching a module off hides it; its data is kept.</small>
          }
        </fieldset>

        @if (!tenant()) {
          <fieldset class="field">
            <span>First administrator <small class="text-muted">(optional)</small></span>
            <label class="field">
              <span>Email</span>
              <input type="email" placeholder="admin@company.com" [formField]="form.adminEmail" />
              @if (form.adminEmail().touched() && form.adminEmail().errors().length) {
                <small class="field__error">{{ form.adminEmail().errors()[0].message }}</small>
              }
            </label>
            <label class="field">
              <span>Display name <small class="text-muted">(new account only)</small></span>
              <input type="text" [formField]="form.adminName" />
            </label>
            <label class="field">
              <span>Initial password <small class="text-muted">(new account only)</small></span>
              <input type="password" autocomplete="new-password" [formField]="form.adminPassword" />
              @if (form.adminPassword().touched() && form.adminPassword().errors().length) {
                <small class="field__error">{{ form.adminPassword().errors()[0].message }}</small>
              }
            </label>
          </fieldset>
        }
      </div>
      <footer class="side-panel__footer">
        <button class="btn btn--ghost" type="button" (click)="ref.close()">Cancel</button>
        <button class="btn" type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : tenant() ? 'Save' : 'Create organization' }}
        </button>
      </footer>
    </form>
  `,
})
export class TenantFormPanel {
  private readonly service = inject(PlatformService);
  protected readonly ref = inject<SidePanelRef<PlatformTenant>>(SidePanelRef);

  /** Tenant to edit; `null` creates a new one. */
  readonly tenant = input<PlatformTenant | null>(null);

  protected readonly allFeatures = FEATURES;
  protected readonly featureLabels = FEATURE_LABELS;
  protected readonly saving = signal(false);
  protected readonly features = linkedSignal<Feature[]>(() => [...(this.tenant()?.features ?? ['TICKETS'])]);

  private readonly model = linkedSignal<TenantForm>(() => ({
    name: this.tenant()?.name ?? '',
    slug: this.tenant()?.slug ?? '',
    isActive: this.tenant()?.isActive ?? true,
    adminEmail: '',
    adminName: '',
    adminPassword: '',
  }));
  protected readonly form = form(this.model, (path) => {
    required(path.name, { message: 'Name is required.' });
    maxLength(path.name, 128, { message: '128 characters maximum.' });
    required(path.slug, { message: 'Identifier is required.', when: () => !this.tenant() });
    pattern(path.slug, /^[a-z][a-z0-9-]{1,31}$/, {
      message: '2 to 32 lowercase letters, digits or dashes, starting with a letter.',
    });
    email(path.adminEmail, { message: 'Enter a valid email address.' });
    validate(path.adminPassword, ({ value }) =>
      value() && value().length < MIN_PASSWORD_LENGTH
        ? { kind: 'minLength', message: `${MIN_PASSWORD_LENGTH} characters minimum.` }
        : undefined,
    );
  });

  protected toggle(feature: Feature): void {
    this.features.update((list) => (list.includes(feature) ? list.filter((f) => f !== feature) : [...list, feature]));
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    await submit(this.form, async () => {
      const { name, slug, isActive, adminEmail, adminName, adminPassword } = this.model();
      const tenant = this.tenant();
      this.saving.set(true);
      try {
        let saved: PlatformTenant;
        if (tenant) {
          saved = await firstValueFrom(this.service.updateTenant(tenant.id, { name: name.trim(), isActive }));
          const changed =
            saved.features.length !== this.features().length || this.features().some((f) => !saved.features.includes(f));
          if (changed) {
            saved = await firstValueFrom(this.service.updateFeatures(tenant.id, this.features()));
          }
        } else {
          saved = await firstValueFrom(
            this.service.createTenant({
              name: name.trim(),
              slug: slug.trim(),
              features: this.features(),
              firstAdminEmail: adminEmail.trim() || null,
              firstAdminDisplayName: adminName.trim() || null,
              firstAdminPassword: adminPassword || null,
            }),
          );
        }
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
