import { apiEnum, ApiEnumValue } from '../http/api-enum';
import { PartyRef } from '../tenancy/tenant.models';
import { TicketPriority, TicketType } from './ticket-classification';
import { UserRef } from './ticket.models';

/** Mirror of the backend `MailSecurity` enum. */
export const MAIL_SECURITIES = apiEnum('SSL_ON_CONNECT', 'START_TLS', 'NONE');
export type MailSecurity = ApiEnumValue<typeof MAIL_SECURITIES>;

export const MAIL_SECURITY_LABELS: Readonly<Record<MailSecurity, string>> = {
  SSL_ON_CONNECT: 'SSL/TLS (port 993)',
  START_TLS: 'STARTTLS (port 143)',
  NONE: 'None (local test servers only)',
};

/** Usual port of each security mode, proposed when it changes. */
export const MAIL_SECURITY_PORTS: Readonly<Record<MailSecurity, number>> = {
  SSL_ON_CONNECT: 993,
  START_TLS: 143,
  NONE: 143,
};

/** Mirror of the backend `MailAuthMethod` enum. */
export const MAIL_AUTH_METHODS = apiEnum('PASSWORD', 'MICROSOFT_OAUTH2');
export type MailAuthMethod = ApiEnumValue<typeof MAIL_AUTH_METHODS>;

export const MAIL_AUTH_LABELS: Readonly<Record<MailAuthMethod, string>> = {
  PASSWORD: 'Password (or app password)',
  MICROSOFT_OAUTH2: 'Microsoft 365 (OAuth2 app registration)',
};

/** Mirror of the backend `InboundEmailStatus` enum. */
export const INBOUND_EMAIL_STATUSES = apiEnum('RECEIVED', 'TICKET_CREATED', 'REPLY_ADDED', 'REJECTED', 'FAILED');
export type InboundEmailStatus = ApiEnumValue<typeof INBOUND_EMAIL_STATUSES>;

export const INBOUND_EMAIL_STATUS_META: Readonly<Record<InboundEmailStatus, { label: string; className: string }>> = {
  RECEIVED: { label: 'Received', className: 'badge--new' },
  TICKET_CREATED: { label: 'Ticket created', className: 'badge--done' },
  REPLY_ADDED: { label: 'Reply added', className: 'badge--done' },
  REJECTED: { label: 'Rejected', className: 'badge--cancelled' },
  FAILED: { label: 'Failed', className: 'badge--hold' },
};

/** Mirror of `InboundMailboxDto`: never the secret, only whether one is set. */
export interface InboundMailbox {
  id: number;
  name: string;
  enabled: boolean;
  host: string;
  port: number;
  security: MailSecurity;
  authMethod: MailAuthMethod;
  username: string;
  hasSecret: boolean;
  microsoftTenantId: string | null;
  clientId: string | null;
  folder: string;
  processedFolder: string | null;
  targetParty: PartyRef;
  defaultSourceParty: PartyRef | null;
  defaultType: TicketType;
  defaultPriority: TicketPriority;
  pollIntervalMinutes: number;
  requireSenderAuthentication: boolean;
  lastPolledAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/** Mirror of `InboundMailboxRequest`; an empty `secret` on an update keeps the current one. */
export interface InboundMailboxRequest {
  name: string;
  enabled: boolean;
  host: string;
  port: number;
  security: MailSecurity;
  authMethod: MailAuthMethod;
  username: string;
  secret: string | null;
  microsoftTenantId: string | null;
  clientId: string | null;
  folder: string;
  processedFolder: string | null;
  targetPartyId: number;
  defaultSourcePartyId: number | null;
  defaultType: TicketType;
  defaultPriority: TicketPriority;
  pollIntervalMinutes: number;
  requireSenderAuthentication: boolean;
}

/** Mirror of `InboundMailboxTestResultDto`. */
export interface InboundMailboxTestResult {
  folder: string;
  messageCount: number;
  unreadCount: number;
}

/** Mirror of `InboundPollResultDto`. */
export interface InboundPollResult {
  read: number;
  ticketsCreated: number;
  repliesAdded: number;
  rejected: number;
  failed: number;
  error: string | null;
}

/** Mirror of `InboundEmailDto`; `ticketNumber` = the tenant's ticket number. */
export interface InboundEmail {
  id: number;
  mailboxId: number;
  messageId: string;
  fromAddress: string;
  fromName: string | null;
  subject: string;
  sentAt: string | null;
  receivedAt: string;
  processedAt: string | null;
  status: InboundEmailStatus;
  details: string | null;
  attempts: number;
  rawSize: number;
  author: UserRef | null;
  ticketNumber: string | null;
}
