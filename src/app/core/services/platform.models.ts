import { apiEnum, ApiEnumValue } from '../http/api-enum';
import { Feature } from '../tenancy/tenant.models';

/** Mirror of `TenantDto` (platform view). */
export interface PlatformTenant {
  id: number;
  slug: string;
  name: string;
  isActive: boolean;
  features: Feature[];
  memberCount: number;
  createdAt: string;
  updatedAt: string | null;
}

/** Mirror of `CreateTenantRequest`: the first admin is optional (an unknown email creates the account). */
export interface CreateTenantRequest {
  name: string;
  slug: string;
  features: Feature[];
  firstAdminEmail: string | null;
  firstAdminDisplayName: string | null;
  firstAdminPassword: string | null;
}

export interface UpdateTenantRequest {
  name: string;
  isActive: boolean;
}

/** Mirror of the backend `AuditAction` enum. */
export const AUDIT_ACTIONS = apiEnum(
  'CREATED',
  'UPDATED',
  'DELETED',
  'RESTORED',
  'LINKED',
  'UNLINKED',
  'SIGNED_IN',
  'SIGN_IN_FAILED',
  'SIGNED_OUT',
  'TOKEN_REFRESHED',
  'SESSIONS_REVOKED',
  'ACCESS_DENIED',
  'FILE_DOWNLOADED',
  'EXPORTED',
  'AUDIT_PURGED',
);
export type AuditAction = ApiEnumValue<typeof AUDIT_ACTIONS>;

/** Mirror of the backend `AuditSource` enum. */
export const AUDIT_SOURCES = apiEnum('API', 'INBOUND_EMAIL', 'WORKER', 'SEED');
export type AuditSource = ApiEnumValue<typeof AUDIT_SOURCES>;

/** Mirror of `AuditLogListItemDto`. */
export interface AuditLogItem {
  id: number;
  occurredAt: string;
  actorId: number | null;
  actorName: string | null;
  actorEmail: string | null;
  isSuperAdminActor: boolean;
  source: AuditSource;
  tenantId: number | null;
  tenantSlug: string | null;
  action: AuditAction;
  entityType: string | null;
  entityId: string | null;
  entityLabel: string | null;
  httpMethod: string | null;
  path: string | null;
}

/** Mirror of `AuditLogDto`: an entry with its changes and request details. */
export interface AuditLogDetail extends AuditLogItem {
  changes: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  traceId: string | null;
}

/** Audit log filters (all optional); `from` / `to` are ISO dates (UTC, both included). */
export interface AuditLogQuery {
  from?: string;
  to?: string;
  tenantId?: number;
  action?: AuditAction;
  source?: AuditSource;
  entityType?: string;
  search?: string;
  page?: number;
}
