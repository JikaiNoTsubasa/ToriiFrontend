import { UserDto } from '../auth/auth.models';

/** Mirror of `CustomerListItemDto` (Torii.Api.Dtos). */
export interface CustomerListItem {
  id: number;
  name: string;
  /** Feature flag: members see the Projects menu. */
  projectsEnabled: boolean;
  memberCount: number;
  createdAt: string;
}

/** Mirror of `CustomerDetailDto` (Torii.Api.Dtos). */
export interface CustomerDetail {
  id: number;
  name: string;
  /** Feature flag: members see the Projects menu. */
  projectsEnabled: boolean;
  createdAt: string;
  updatedAt: string | null;
  members: UserDto[];
}

/** Mirror of `CustomerUpsertRequest` (Torii.Api.Dtos). */
export interface CustomerUpsertRequest {
  name: string;
  projectsEnabled: boolean;
}
