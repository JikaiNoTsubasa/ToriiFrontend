import { PartyRef } from '../tenancy/tenant.models';

/** The signed-in user's own profile — mirror of `ProfileDto`. */
export interface Profile {
  id: number;
  email: string;
  displayName: string;
  /** Free-text position in the company (`null` = none). */
  position: string | null;
  /** Default avatar, or the uploaded one (`/api/users/{id}/avatar?v=…`, served through the dev proxy). */
  avatarUrl: string;
  hasCustomAvatar: boolean;
  isSuperAdmin: boolean;
  createdAt: string;
  /** The user's teams and customers in every tenant. */
  parties: PartyRef[];
}
