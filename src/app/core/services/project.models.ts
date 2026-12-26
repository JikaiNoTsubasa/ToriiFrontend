import { CustomerRef, UserRef } from './ticket.models';

/** Mirror of `ProjectCategoryRefDto` (Torii.Api.Dtos). */
export interface ProjectCategoryRef {
  id: number;
  name: string;
}

/** Mirror of `ProjectDto` (Torii.Api.Dtos): a project of the current tenant. */
export interface Project {
  id: number;
  /** Code, unique in the tenant, e.g. `PRJ000042`. */
  code: string;
  name: string;
  category: ProjectCategoryRef;
  /** Customer of the tenant the project is for (`null` = none). */
  customer: CustomerRef | null;
  createdBy: UserRef;
  createdAt: string;
  updatedAt: string | null;
}

/** Mirror of `ProjectOptionsDto`: the tenant's customers and categories, for the project form. */
export interface ProjectOptions {
  customers: CustomerRef[];
  categories: ProjectCategoryRef[];
}

/** Project creation (project managers); `customerId` optional (a customer of the tenant). */
export interface CreateProjectRequest {
  name: string;
  categoryId: number;
  customerId: number | null;
}

/** Project update (project managers); `customerId: null` unlinks the customer. */
export interface UpdateProjectRequest {
  name: string;
  categoryId: number;
  customerId: number | null;
}
