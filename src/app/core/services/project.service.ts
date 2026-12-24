import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PagedResult } from '../http/paged-result';
import { TenantService } from '../tenancy/tenant.service';
import { CreateProjectRequest, Project, ProjectOptions, UpdateProjectRequest } from './project.models';
import { ProjectSort } from './project-sort';

/**
 * Project list query: `search` matches the code or the name; `categoryIds` / `customerIds`
 * keep the projects of one of them (`null` = any); `page` is 1-based.
 */
export interface ProjectListQuery {
  search: string;
  categoryIds: readonly number[] | null;
  customerIds: readonly number[] | null;
  page: number;
  pageSize: number;
  sort: ProjectSort;
}

/**
 * Projects of the current tenant (`/api/t/{slug}/projects`, staff members, PROJECTS feature).
 * Reads = signal resources (create them in an injection context); writes =
 * Observables. Errors go through errorInterceptor (toast + AppError).
 */
@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly http = inject(HttpClient);
  private readonly tenants = inject(TenantService);

  private get baseUrl(): string {
    return this.tenants.api('projects');
  }

  /**
   * One page of the visible projects, sorted by the API; reloads whenever `query()` changes
   * (`undefined` = no request).
   */
  visibleProjects(query: () => ProjectListQuery | undefined): HttpResourceRef<PagedResult<Project> | undefined> {
    return httpResource<PagedResult<Project>>(() => {
      const q = query();
      if (!q) {
        return undefined;
      }
      const params: Record<string, string | number | readonly number[]> = {
        page: q.page,
        pageSize: q.pageSize,
        sort: q.sort.field,
        dir: q.sort.direction,
      };
      if (q.search) {
        params['search'] = q.search;
      }
      if (q.categoryIds) {
        params['categoryId'] = q.categoryIds;
      }
      if (q.customerIds) {
        params['customerId'] = q.customerIds;
      }
      return { url: this.baseUrl, params };
    });
  }

  /** Project details; reloads when `code()` changes. */
  project(code: () => string | undefined): HttpResourceRef<Project | undefined> {
    return httpResource<Project>(() => {
      const value = code();
      return value ? `${this.baseUrl}/${encodeURIComponent(value)}` : undefined;
    });
  }

  /** The tenant's customers and categories (choices of the project form). */
  options(): HttpResourceRef<ProjectOptions> {
    return httpResource<ProjectOptions>(() => `${this.baseUrl}/options`, {
      defaultValue: { customers: [], categories: [] },
    });
  }

  create(request: CreateProjectRequest): Observable<Project> {
    return this.http.post<Project>(this.baseUrl, request);
  }

  update(code: string, request: UpdateProjectRequest): Observable<Project> {
    return this.http.put<Project>(`${this.baseUrl}/${encodeURIComponent(code)}`, request);
  }

  delete(code: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(code)}`);
  }
}
