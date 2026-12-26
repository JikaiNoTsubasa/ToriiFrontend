import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, maxLength, required, submit } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { PARTY_LABELS, PartyDetail } from '../../core/services/tenant-settings.models';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { PartyKind } from '../../core/tenancy/tenant.models';
import { SidePanelRef } from '../../shared/side-panel/side-panel.models';

/**
 * Side panel form creating a team or customer of the tenant, or renaming one when `party` is
 * given (names are unique per tenant and kind). Closes the panel with the saved {@link PartyDetail}.
 */
@Component({
  selector: 'app-party-form-panel',
  imports: [FormField],
  template: `
    <form class="side-panel__form" novalidate (submit)="save($event)">
      <div class="side-panel__body">
        <label class="field">
          <span>Name</span>
          <input type="text" [placeholder]="labels().one + ' name'" [formField]="form.name" />
          @if (form.name().touched() && form.name().errors().length) {
            <small class="field__error">{{ form.name().errors()[0].message }}</small>
          }
        </label>
      </div>
      <footer class="side-panel__footer">
        <button class="btn btn--ghost" type="button" (click)="ref.close()">Cancel</button>
        <button class="btn" type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : party() ? 'Save' : 'Create ' + labels().one.toLowerCase() }}
        </button>
      </footer>
    </form>
  `,
})
export class PartyFormPanel {
  private readonly service = inject(TenantSettingsService);
  protected readonly ref = inject<SidePanelRef<PartyDetail>>(SidePanelRef);

  readonly kind = input.required<PartyKind>();
  /** Party to rename; `null` creates a new one. */
  readonly party = input<{ id: number; name: string } | null>(null);

  protected readonly labels = computed(() => PARTY_LABELS[this.kind()]);
  protected readonly saving = signal(false);

  private readonly model = linkedSignal(() => ({ name: this.party()?.name ?? '' }));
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
      const name = this.model().name.trim();
      const party = this.party();
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(
          party
            ? this.service.renameParty(this.kind(), party.id, name)
            : this.service.createParty(this.kind(), name),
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
