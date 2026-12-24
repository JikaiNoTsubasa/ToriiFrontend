import { PartyKind, PartyRef } from '../tenancy/tenant.models';
import { TicketPriority, TicketType } from './ticket-classification';
import { TicketStatus } from './ticket-status';

/**
 * Ticket listed for the signed-in user in the current tenant — mirror of the backend
 * `TicketListItemDto` (Torii.Api.Dtos). `number` is the tenant's own number (`T26000001`),
 * `reference` the platform-wide one shared by every tenant involved (`TK26-XXXX-XXXX`).
 * Only the channels the user takes part in are returned.
 */
export interface TicketListItem {
  number: string;
  reference: string;
  title: string;
  /** Ticket-level, shared by all its channels. */
  type: TicketType;
  priority: TicketPriority;
  /** Creator; `null` only for legacy tickets without any message. */
  createdBy: UserRef | null;
  createdAt: string;
  channels: TicketChannel[];
}

/** Minimal user reference for display — mirror of `UserRefDto`. */
export interface UserRef {
  id: number;
  displayName: string;
  avatarUrl: string;
}

/** (Bidirectional) channel of a ticket between parties (possibly of other tenants), with its own status. */
export interface TicketChannel {
  id: number;
  status: TicketStatus;
  /** Last status change; `null` while still in the initial status. */
  statusChangedAt: string | null;
  participants: ChannelParticipant[];
}

/** Party (team or customer, of any tenant) of a channel — mirror of `ChannelParticipantDto`. */
export interface ChannelParticipant {
  partyId: number;
  partyName: string;
  kind: PartyKind;
  tenantId: number;
  tenantName: string;
  /** One of the signed-in user's parties in the current tenant. */
  isOwn: boolean;
}

/** "Party · Tenant" for a party of another tenant, the party name otherwise. */
export function partyLabel(party: { name: string; tenantId: number; tenantName: string }, currentTenantId: number | null): string {
  return party.tenantId === currentTenantId ? party.name : `${party.name} · ${party.tenantName}`;
}

/** {@link partyLabel} of a channel participant. */
export function participantLabel(p: ChannelParticipant, currentTenantId: number | null): string {
  return partyLabel({ name: p.partyName, tenantId: p.tenantId, tenantName: p.tenantName }, currentTenantId);
}

/**
 * Labels of the other side of channels: the parties that are not the user's own (all of them when
 * the user belongs to every participant), "Party · Tenant" for those of another organization.
 */
export function counterpartLabels(participants: readonly ChannelParticipant[]): string[] {
  const home = participants.find((p) => p.isOwn)?.tenantId ?? null;
  const others = participants.filter((p) => !p.isOwn);
  return [...new Set((others.length ? others : participants).map((p) => participantLabel(p, home)))];
}

/**
 * Ticket details as seen by the signed-in user — mirror of `TicketDetailDto`. `channels`
 * lists the internal threads first; `ownParties` are the user's parties of the tenant taking part
 * in the ticket, each of which can have an internal thread (created by its first message).
 */
export interface TicketDetail extends TicketListItem {
  channels: TicketChannelDetail[];
  ownParties: PartyRef[];
}

/** Tenant number of a ticket found by its reference — mirror of `TicketByReferenceDto`. */
export interface TicketByReference {
  number: string;
}

/**
 * Channel with its conversation — mirror of `TicketChannelDetailDto`: messages and activity
 * events (both oldest first, merged into one feed by the UI) and the attached files.
 * `isInternal`: the private thread of its single participant (seen by its members only, no
 * status).
 */
export interface TicketChannelDetail extends TicketChannel {
  isInternal: boolean;
  messages: TicketMessage[];
  activities: TicketActivity[];
  files: ChannelFile[];
}

/**
 * Internal thread not created yet (no message so far): shown with a negative id
 * (`-partyId`) until its first message creates it.
 */
export function draftInternalThread(party: PartyRef): TicketChannelDetail {
  return {
    id: -party.id,
    isInternal: true,
    status: 'NEW',
    statusChangedAt: null,
    participants: [
      { partyId: party.id, partyName: party.name, kind: party.kind, tenantId: party.tenantId, tenantName: party.tenantName, isOwn: true },
    ],
    messages: [],
    activities: [],
    files: [],
  };
}

/** The thread exists on the server (a draft internal thread has a negative id). */
export function isSavedChannel(channel: TicketChannel): boolean {
  return channel.id > 0;
}

/** File attached to a channel — mirror of `ChannelFileDto` (`fileId` is shared by forwards). */
export interface ChannelFile {
  fileId: number;
  fileName: string;
  contentType: string;
  size: number;
  addedBy: UserRef;
  addedAt: string;
  isForwarded: boolean;
}

/** File reference — mirror of `FileRefDto`. */
export interface FileRef {
  fileId: number;
  fileName: string;
  contentType: string;
  size: number;
}

/** Activity kinds — mirror of the backend `TicketActivityType` enum. */
export type TicketActivityType =
  | 'CHANNEL_OPENED'
  | 'STATUS_CHANGED'
  | 'FILE_UPLOADED'
  | 'FILE_FORWARDED'
  | 'TYPE_CHANGED'
  | 'PRIORITY_CHANGED';

/** Activity event of a channel — mirror of `TicketActivityDto` (fields depend on `type`). */
export interface TicketActivity {
  id: number;
  type: TicketActivityType;
  actor: UserRef;
  createdAt: string;
  /** STATUS_CHANGED: previous status (`null` when unknown, e.g. backfilled history). */
  fromStatus: TicketStatus | null;
  toStatus: TicketStatus | null;
  /** TYPE_CHANGED (ticket-wide, logged in every channel of the ticket). */
  fromType: TicketType | null;
  toType: TicketType | null;
  /** PRIORITY_CHANGED (ticket-wide, logged in every channel of the ticket). */
  fromPriority: TicketPriority | null;
  toPriority: TicketPriority | null;
  /** FILE_UPLOADED / FILE_FORWARDED. */
  file: FileRef | null;
}

/** File forward destination — mirror of `ForwardFileRequest`. */
export interface ForwardFileRequest {
  targetChannelId: number | null;
  sourcePartyId: number | null;
  targetPartyId: number | null;
}

/** Mirror of `ForwardFileResultDto`. */
export interface ForwardFileResult {
  channelId: number;
  channelCreated: boolean;
}

/** Message of a channel — mirror of `TicketMessageDto`. */
export interface TicketMessage {
  id: number;
  channelId: number;
  author: UserRef;
  /** The author's party in this channel. */
  authorPartyName: string | null;
  /** Written by the signed-in user. */
  isMine: boolean;
  /** Written by someone of the user's own party(ies). */
  isOwnSide: boolean;
  /**
   * HTML from the rich text editor (rendered through Angular's sanitizer). For a forward,
   * the forwarder's optional comment (may be empty).
   */
  content: string;
  createdAt: string;
  /** Original message when this one is a forward. */
  forwarded: ForwardedMessage | null;
}

/** Original of a forwarded message — mirror of `ForwardedMessageDto`. */
export interface ForwardedMessage {
  id: number;
  author: UserRef;
  authorPartyName: string | null;
  content: string;
  createdAt: string;
}

/**
 * Forward destination — mirror of `ForwardMessageRequest`: either an existing channel
 * (`targetChannelId`) or a source/target party pair (channel reused or created).
 */
export interface ForwardMessageRequest {
  targetChannelId: number | null;
  sourcePartyId: number | null;
  targetPartyId: number | null;
  comment: string | null;
}

/** Mirror of `ForwardResultDto`. */
export interface ForwardResult {
  channelId: number;
  channelCreated: boolean;
  message: TicketMessage;
}

/** New channel on an existing ticket — mirror of `OpenChannelRequest`. */
export interface OpenChannelRequest {
  sourcePartyId: number;
  targetPartyId: number;
  content: string;
}

/** Minimal customer reference — mirror of `CustomerRefDto`. */
export interface CustomerRef {
  id: number;
  name: string;
}

/**
 * Party of the signed-in user in the tenant that may send tickets, with its allowed targets
 * (active ticket edges, possibly parties of other tenants) — mirror of `TicketSendOptionDto`.
 */
export interface TicketSendOption {
  party: PartyRef;
  targets: PartyRef[];
}

/** Ticket creation — mirror of `CreateTicketRequest`; `content` (HTML) is the first message. */
export interface CreateTicketRequest {
  sourcePartyId: number;
  targetPartyId: number;
  title: string;
  content: string;
  type: TicketType;
  priority: TicketPriority;
}
