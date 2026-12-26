import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, max, maxLength, min, required, submit, validate } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { AdminTicketEdgeService } from '../../core/services/admin-ticket-edge.service';
import {
  InboundMailbox,
  MAIL_AUTH_LABELS,
  MAIL_AUTH_METHODS,
  MAIL_SECURITIES,
  MAIL_SECURITY_LABELS,
  MAIL_SECURITY_PORTS,
  MailAuthMethod,
  MailSecurity,
} from '../../core/services/inbound-mailbox.models';
import { InboundMailboxService } from '../../core/services/inbound-mailbox.service';
import {
  DEFAULT_TICKET_PRIORITY,
  DEFAULT_TICKET_TYPE,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_META,
  TICKET_TYPE_META,
  TICKET_TYPES,
  TicketPriority,
  TicketType,
} from '../../core/services/ticket-classification';
import { TenantSettingsService } from '../../core/services/tenant-settings.service';
import { PARTY_KIND_LABELS, PartyRef } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { SidePanelRef } from '../../shared/side-panel/side-panel.models';

/** Form model; `<select>` ids as strings ('' = none). */
interface MailboxForm {
  name: string;
  enabled: boolean;
  host: string;
  port: number;
  security: MailSecurity;
  authMethod: MailAuthMethod;
  username: string;
  secret: string;
  microsoftTenantId: string;
  clientId: string;
  folder: string;
  processedFolder: string;
  targetPartyId: string;
  defaultSourcePartyId: string;
  defaultType: TicketType;
  defaultPriority: TicketPriority;
  pollIntervalMinutes: number;
  requireSenderAuthentication: boolean;
}

/**
 * Side panel creating or editing an inbound mailbox (R36): IMAP connection (password or
 * Microsoft 365 OAuth2), folders, the party receiving the tickets and the defaults of the created
 * tickets. The secret is never sent back: left empty on an edit, the current one is kept.
 * Closes the panel with the saved {@link InboundMailbox}.
 */
@Component({
  selector: 'app-mailbox-form-panel',
  imports: [FormField],
  template: `
    <form class="side-panel__form" novalidate (submit)="save($event)">
      <div class="side-panel__body">
        <label class="field">
          <span>Name</span>
          <input type="text" placeholder="Support mailbox" [formField]="form.name" />
          @if (form.name().touched() && form.name().errors().length) {
            <small class="field__error">{{ form.name().errors()[0].message }}</small>
          }
        </label>
        <label class="field field--checkbox">
          <input type="checkbox" [formField]="form.enabled" />
          <span>Enabled <small class="text-muted">(read automatically every few minutes)</small></span>
        </label>

        <h3 class="panel__title">Connection (IMAP)</h3>
        <label class="field">
          <span>Server</span>
          <input type="text" placeholder="imap.company.com" [formField]="form.host" />
          @if (form.host().touched() && form.host().errors().length) {
            <small class="field__error">{{ form.host().errors()[0].message }}</small>
          }
        </label>
        <div class="settings-inline">
          <label class="field settings-inline__grow">
            <span>Security</span>
            <select [value]="model().security" (change)="setSecurity($any($event.target).value)">
              @for (s of securities; track s) {
                <option [value]="s">{{ securityLabels[s] }}</option>
              }
            </select>
          </label>
          <label class="field">
            <span>Port</span>
            <input type="number" [formField]="form.port" />
          </label>
        </div>
        <label class="field">
          <span>Authentication</span>
          <select [formField]="form.authMethod">
            @for (a of authMethods; track a) {
              <option [value]="a">{{ authLabels[a] }}</option>
            }
          </select>
        </label>
        <label class="field">
          <span>Username <small class="text-muted">(the mailbox address)</small></span>
          <input type="text" autocomplete="off" [formField]="form.username" />
          @if (form.username().touched() && form.username().errors().length) {
            <small class="field__error">{{ form.username().errors()[0].message }}</small>
          }
        </label>
        @if (isOAuth()) {
          <label class="field">
            <span>Microsoft tenant id</span>
            <input type="text" autocomplete="off" [formField]="form.microsoftTenantId" />
            @if (form.microsoftTenantId().touched() && form.microsoftTenantId().errors().length) {
              <small class="field__error">{{ form.microsoftTenantId().errors()[0].message }}</small>
            }
          </label>
          <label class="field">
            <span>Client id <small class="text-muted">(app registration with IMAP.AccessAsApp)</small></span>
            <input type="text" autocomplete="off" [formField]="form.clientId" />
            @if (form.clientId().touched() && form.clientId().errors().length) {
              <small class="field__error">{{ form.clientId().errors()[0].message }}</small>
            }
          </label>
        }
        <label class="field">
          <span>
            {{ isOAuth() ? 'Client secret' : 'Password' }}
            @if (mailbox()?.hasSecret) {
              <small class="text-muted">(set — leave empty to keep it)</small>
            }
          </span>
          <input type="password" autocomplete="new-password" [formField]="form.secret" />
          @if (form.secret().touched() && form.secret().errors().length) {
            <small class="field__error">{{ form.secret().errors()[0].message }}</small>
          }
        </label>
        <div class="settings-inline">
          <label class="field settings-inline__grow">
            <span>Folder read</span>
            <input type="text" [formField]="form.folder" />
          </label>
          <label class="field settings-inline__grow">
            <span>Move processed to <small class="text-muted">(optional)</small></span>
            <input type="text" placeholder="Processed" [formField]="form.processedFolder" />
          </label>
        </div>
        @if (form.processedFolder().errors().length) {
          <small class="field__error">{{ form.processedFolder().errors()[0].message }}</small>
        }
        <label class="field">
          <span>Read every (minutes)</span>
          <input type="number" [formField]="form.pollIntervalMinutes" />
          @if (form.pollIntervalMinutes().errors().length) {
            <small class="field__error">{{ form.pollIntervalMinutes().errors()[0].message }}</small>
          }
        </label>

        <h3 class="panel__title">Tickets</h3>
        <label class="field">
          <span>Received by</span>
          <select [formField]="form.targetPartyId">
            <option value="">Select a team or customer…</option>
            @for (p of targets(); track p.id) {
              <option [value]="p.id">{{ p.label }}</option>
            }
          </select>
          @if (form.targetPartyId().touched() && form.targetPartyId().errors().length) {
            <small class="field__error">{{ form.targetPartyId().errors()[0].message }}</small>
          }
        </label>
        <label class="field">
          <span>Default sender <small class="text-muted">(optional)</small></span>
          <select [formField]="form.defaultSourcePartyId">
            <option value="">None: unknown senders are rejected</option>
            @for (p of sources(); track p.id) {
              <option [value]="p.id">{{ partyLabel(p) }}</option>
            }
          </select>
          <small class="text-muted">
            Party of the ticket when the sender belongs to none (only parties with an active edge to the recipient).
          </small>
        </label>
        <label class="field field--checkbox">
          <input type="checkbox" [formField]="form.requireSenderAuthentication" />
          <span>Require sender authentication <small class="text-muted">(SPF / DKIM / DMARC must pass)</small></span>
        </label>
        <div class="settings-inline">
          <label class="field settings-inline__grow">
            <span>Default type</span>
            <select [formField]="form.defaultType">
              @for (t of types; track t) {
                <option [value]="t">{{ typeMeta[t].label }}</option>
              }
            </select>
          </label>
          <label class="field settings-inline__grow">
            <span>Default priority</span>
            <select [formField]="form.defaultPriority">
              @for (p of priorities; track p) {
                <option [value]="p">{{ priorityMeta[p].label }}</option>
              }
            </select>
          </label>
        </div>
      </div>
      <footer class="side-panel__footer">
        <button class="btn btn--ghost" type="button" (click)="ref.close()">Cancel</button>
        <button class="btn" type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : mailbox() ? 'Save' : 'Create mailbox' }}
        </button>
      </footer>
    </form>
  `,
})
export class MailboxFormPanel {
  private readonly service = inject(InboundMailboxService);
  private readonly settings = inject(TenantSettingsService);
  private readonly tenants = inject(TenantService);
  protected readonly ref = inject<SidePanelRef<InboundMailbox>>(SidePanelRef);

  /** Mailbox to edit; `null` creates a new one. */
  readonly mailbox = input<InboundMailbox | null>(null);

  protected readonly securities = MAIL_SECURITIES;
  protected readonly securityLabels = MAIL_SECURITY_LABELS;
  protected readonly authMethods = MAIL_AUTH_METHODS;
  protected readonly authLabels = MAIL_AUTH_LABELS;
  protected readonly types = TICKET_TYPES;
  protected readonly typeMeta = TICKET_TYPE_META;
  protected readonly priorities = TICKET_PRIORITIES;
  protected readonly priorityMeta = TICKET_PRIORITY_META;
  protected readonly saving = signal(false);

  private readonly teams = this.settings.parties(() => 'TEAM');
  private readonly customers = this.settings.parties(() => 'CUSTOMER');
  private readonly edges = inject(AdminTicketEdgeService).edges();

  protected readonly model = linkedSignal<MailboxForm>(() => {
    const m = this.mailbox();
    return {
      name: m?.name ?? '',
      enabled: m?.enabled ?? true,
      host: m?.host ?? '',
      port: m?.port ?? MAIL_SECURITY_PORTS.SSL_ON_CONNECT,
      security: m?.security ?? 'SSL_ON_CONNECT',
      authMethod: m?.authMethod ?? 'PASSWORD',
      username: m?.username ?? '',
      secret: '',
      microsoftTenantId: m?.microsoftTenantId ?? '',
      clientId: m?.clientId ?? '',
      folder: m?.folder ?? 'INBOX',
      processedFolder: m?.processedFolder ?? '',
      targetPartyId: m ? String(m.targetParty.id) : '',
      defaultSourcePartyId: m?.defaultSourceParty ? String(m.defaultSourceParty.id) : '',
      defaultType: m?.defaultType ?? DEFAULT_TICKET_TYPE,
      defaultPriority: m?.defaultPriority ?? DEFAULT_TICKET_PRIORITY,
      pollIntervalMinutes: m?.pollIntervalMinutes ?? 5,
      requireSenderAuthentication: m?.requireSenderAuthentication ?? true,
    };
  });
  protected readonly isOAuth = computed(() => this.model().authMethod === 'MICROSOFT_OAUTH2');

  protected readonly form = form(this.model, (path) => {
    required(path.name, { message: 'Name is required.' });
    maxLength(path.name, 100, { message: '100 characters maximum.' });
    required(path.host, { message: 'Server is required.' });
    min(path.port, 1, { message: 'Port between 1 and 65535.' });
    max(path.port, 65535, { message: 'Port between 1 and 65535.' });
    required(path.username, { message: 'Username is required.' });
    required(path.secret, {
      message: 'Required for a new mailbox.',
      when: () => !this.mailbox()?.hasSecret,
    });
    required(path.microsoftTenantId, { message: 'Required for Microsoft 365.', when: () => this.isOAuth() });
    required(path.clientId, { message: 'Required for Microsoft 365.', when: () => this.isOAuth() });
    required(path.folder, { message: 'Folder is required.' });
    validate(path.processedFolder, ({ value, valueOf }) =>
      value().trim() && value().trim().toLowerCase() === valueOf(path.folder).trim().toLowerCase()
        ? { kind: 'sameFolder', message: 'Must differ from the folder read.' }
        : undefined,
    );
    min(path.pollIntervalMinutes, 1, { message: 'Between 1 and 1440 minutes.' });
    max(path.pollIntervalMinutes, 1440, { message: 'Between 1 and 1440 minutes.' });
    required(path.targetPartyId, { message: 'Select who receives the tickets.' });
  });

  /** Teams and customers of the tenant. */
  protected readonly targets = computed(() => [
    ...this.teams.value().map((p) => ({ id: p.id, label: `${p.name} (${PARTY_KIND_LABELS.TEAM})` })),
    ...this.customers.value().map((p) => ({ id: p.id, label: `${p.name} (${PARTY_KIND_LABELS.CUSTOMER})` })),
  ]);

  /** Parties with an active edge to the selected target (cross-tenant ones included). */
  protected readonly sources = computed<PartyRef[]>(() => {
    const target = Number(this.model().targetPartyId);
    return this.edges
      .value()
      .filter((e) => e.isActive && e.target.id === target)
      .map((e) => e.source);
  });

  protected partyLabel(party: PartyRef): string {
    const foreign = party.tenantId !== this.tenants.current()?.id;
    return `${party.name} (${PARTY_KIND_LABELS[party.kind]}${foreign ? ` — ${party.tenantName}` : ''})`;
  }

  /** Proposes the usual port of the new security mode. */
  protected setSecurity(security: MailSecurity): void {
    this.model.update((m) => ({ ...m, security, port: MAIL_SECURITY_PORTS[security] }));
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    await submit(this.form, async () => {
      const m = this.model();
      const oauth = m.authMethod === 'MICROSOFT_OAUTH2';
      const sourceId = Number(m.defaultSourcePartyId);
      const request = {
        name: m.name.trim(),
        enabled: m.enabled,
        host: m.host.trim(),
        port: Number(m.port),
        security: m.security,
        authMethod: m.authMethod,
        username: m.username.trim(),
        secret: m.secret || null,
        microsoftTenantId: oauth ? m.microsoftTenantId.trim() : null,
        clientId: oauth ? m.clientId.trim() : null,
        folder: m.folder.trim(),
        processedFolder: m.processedFolder.trim() || null,
        targetPartyId: Number(m.targetPartyId),
        // A default sender without an edge to the (possibly changed) target is dropped.
        defaultSourcePartyId: this.sources().some((p) => p.id === sourceId) ? sourceId : null,
        defaultType: m.defaultType,
        defaultPriority: m.defaultPriority,
        pollIntervalMinutes: Number(m.pollIntervalMinutes),
        requireSenderAuthentication: m.requireSenderAuthentication,
      };
      const mailbox = this.mailbox();
      this.saving.set(true);
      try {
        const saved = await firstValueFrom(mailbox ? this.service.update(mailbox.id, request) : this.service.create(request));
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
