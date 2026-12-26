import { UserDto } from '../auth/auth.models';
import { apiEnum, ApiEnumValue } from '../http/api-enum';

/** Module that can be switched on for a tenant — mirror of the backend `Feature` enum. */
export const FEATURES = apiEnum('TICKETS', 'PROJECTS');
export type Feature = ApiEnumValue<typeof FEATURES>;

/** Role of a staff member inside one tenant — mirror of the backend `TenantRole` enum. */
export const TENANT_ROLES = apiEnum('TENANT_ADMIN', 'PROJECT_MANAGER');
export type TenantRole = ApiEnumValue<typeof TENANT_ROLES>;

/** Kind of party taking part in ticket channels — mirror of the backend `PartyKind` enum. */
export const PARTY_KINDS = apiEnum('TEAM', 'CUSTOMER');
export type PartyKind = ApiEnumValue<typeof PARTY_KINDS>;

export const TENANT_ROLE_LABELS: Readonly<Record<TenantRole, string>> = {
  TENANT_ADMIN: 'Administrator',
  PROJECT_MANAGER: 'Project manager',
};

export const PARTY_KIND_LABELS: Readonly<Record<PartyKind, string>> = {
  TEAM: 'Team',
  CUSTOMER: 'Customer',
};

export const FEATURE_LABELS: Readonly<Record<Feature, string>> = {
  TICKETS: 'Tickets',
  PROJECTS: 'Projects',
};

/** Feature a role needs to grant anything (mirror of `TenantRoles.RequiredFeature`). */
export const ROLE_REQUIRED_FEATURE: Readonly<Partial<Record<TenantRole, Feature>>> = {
  PROJECT_MANAGER: 'PROJECTS',
};

/** Mirror of `PartyRefDto`: a team or customer, with its tenant (parties of other tenants show up in shared channels). */
export interface PartyRef {
  id: number;
  name: string;
  kind: PartyKind;
  tenantId: number;
  tenantName: string;
}

/** Mirror of `MeTenantDto`: a tenant the signed-in user can reach. */
export interface MeTenant {
  id: number;
  slug: string;
  name: string;
  isActive: boolean;
  features: Feature[];
  /** Active staff member (otherwise: portal user, or super admin). */
  isStaff: boolean;
  /** Effective roles (feature enabled; every role for a super admin). */
  roles: TenantRole[];
  /** The user's teams (as staff) and customers in this tenant. */
  parties: PartyRef[];
  unreadNotifications: number;
}

/** Mirror of `MeDto` (`GET /api/me`). */
export interface Me {
  user: UserDto;
  isSuperAdmin: boolean;
  tenants: MeTenant[];
}
