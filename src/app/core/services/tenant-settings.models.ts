import { Feature, PartyKind, PartyRef, TenantRole } from '../tenancy/tenant.models';
import { UserRef } from './ticket.models';

/** Mirror of `TenantSettingsDto`: the tenant as seen by its administrators (slug and features read-only). */
export interface TenantSettings {
  id: number;
  slug: string;
  name: string;
  features: Feature[];
}

/** Mirror of `TenantMemberDto`: a staff member of the tenant. */
export interface TenantMember {
  id: number;
  user: UserRef;
  email: string;
  /** Active in this organization (the account itself is untouched). */
  isActive: boolean;
  roles: TenantRole[];
  teams: PartyRef[];
  createdAt: string;
}

/**
 * Mirror of `AddTenantMemberRequest`: an existing account is linked; an unknown email creates
 * one (`displayName` and `password` required then).
 */
export interface AddTenantMemberRequest {
  email: string;
  displayName: string | null;
  password: string | null;
  roles: TenantRole[];
}

export interface UpdateTenantMemberRequest {
  isActive: boolean;
  roles: TenantRole[];
}

/** Mirror of `PartyListItemDto`: a team or customer of the tenant. */
export interface PartyListItem {
  id: number;
  name: string;
  memberCount: number;
  createdAt: string;
}

/** Mirror of `PartyMemberDto`. */
export interface PartyMember {
  user: UserRef;
  email: string;
  isActive: boolean;
}

/** Mirror of `PartyDetailDto`. */
export interface PartyDetail {
  id: number;
  name: string;
  kind: PartyKind;
  createdAt: string;
  updatedAt: string | null;
  members: PartyMember[];
}

/** Mirror of `AddCustomerMemberRequest`: a portal user added by email (an unknown email creates the account). */
export interface AddCustomerMemberRequest {
  email: string;
  displayName: string | null;
  password: string | null;
}

/** Route segment of each kind of party in the settings (`/settings/teams`, `/settings/customers`). */
export const PARTY_SEGMENTS: Readonly<Record<PartyKind, string>> = {
  TEAM: 'teams',
  CUSTOMER: 'customers',
};

export const PARTY_LABELS: Readonly<Record<PartyKind, { one: string; many: string }>> = {
  TEAM: { one: 'Team', many: 'Teams' },
  CUSTOMER: { one: 'Customer', many: 'Customers' },
};
