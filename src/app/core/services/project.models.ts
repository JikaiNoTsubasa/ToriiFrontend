import { CustomerRef, UserRef } from './ticket.models';

/** Mirror of `ProjectCategoryRefDto` (Torii.Api.Dtos). */
export interface ProjectCategoryRef {
  id: number;
  name: string;
}

/** Mirror of `ProjectDto` (Torii.Api.Dtos): a project of one of the user's customers. */
export interface Project {
  id: number;
  /** Unique code, e.g. `PRJ000042`. */
  code: string;
  name: string;
  category: ProjectCategoryRef;
  customer: CustomerRef;
  createdBy: UserRef;
  createdAt: string;
  updatedAt: string | null;
}

/** Mirror of `ProjectOptionsDto`: the user's customers and the categories, for the project form. */
export interface ProjectOptions {
  customers: CustomerRef[];
  categories: ProjectCategoryRef[];
}

export interface CreateProjectRequest {
  name: string;
  categoryId: number;
  customerId: number;
}

/** The customer of a project cannot change. */
export interface UpdateProjectRequest {
  name: string;
  categoryId: number;
}

/** Mirror of `ProjectAccessDto`: the Projects feature is enabled for one of the user's customers. */
export interface ProjectAccess {
  enabled: boolean;
}
