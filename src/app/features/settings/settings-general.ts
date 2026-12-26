import { Component, inject, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { NotificationService } from '../../core/notifications/notification.service';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { FEATURE_LABELS } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { Topbar } from '../../layout/topbar/topbar';

/** General settings of the tenant: its name (the slug and the features are set by the platform). */
@Component({
  selector: 'app-settings-general',
  imports: [Topbar, FormField],
  template: `
    <app-topbar heading="Organization settings" />
    <div class="page">
      @if (settings.value(); as s) {
        <form class="panel settings-form" novalidate (submit)="save($event)">
          <label class="field">
            <span>Name</span>
            <input type="text" [formField]="form.name" />
            @if (form.name().touched() && form.name().errors().length) {
              <small class="field__error">{{ form.name().errors()[0].message }}</small>
            }
          </label>
          <dl class="detail__meta">
            <div class="detail__meta-item">
              <dt class="text-muted">Identifier</dt>
              <dd class="table__code">{{ s.slug }}</dd>
            </div>
            <div class="detail__meta-item">
              <dt class="text-muted">Modules</dt>
              <dd>
                @for (feature of s.features; track feature) {
                  <span class="badge badge--done">{{ featureLabels[feature] }}</span>
                } @empty {
                  <span class="text-muted">None</span>
                }
              </dd>
            </div>
          </dl>
          <p class="text-muted">The identifier and the modules are managed by the platform administrators.</p>
          <div>
            <button class="btn" type="submit" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button>
          </div>
        </form>
      } @else if (settings.isLoading()) {
        <p class="text-muted">Loading…</p>
      }
    </div>
  `,
})
export class SettingsGeneral {
  private readonly service = inject(TenantSettingsService);
  private readonly tenants = inject(TenantService);
  private readonly notifications = inject(NotificationService);

  protected readonly settings = this.service.settings();
  protected readonly featureLabels = FEATURE_LABELS;
  protected readonly saving = signal(false);

  private readonly model = linkedSignal(() => ({ name: this.settings.value()?.name ?? '' }));
  protected readonly form = form(this.model, (path) => {
    required(path.name, { message: 'Name is required.' });
    maxLength(path.name, 128, { message: '128 characters maximum.' });
  });

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    await submit(this.form, async () => {
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(this.service.rename(this.model().name.trim()));
        this.settings.set(saved);
        this.notifications.success('Organization renamed', saved.name);
        this.tenants.reload().subscribe({ error: () => {} });
      } catch {
        // Error already notified by errorInterceptor.
      } finally {
        this.saving.set(false);
      }
      return undefined;
    });
  }
}
