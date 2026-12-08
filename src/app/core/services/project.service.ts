import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PagedResult } from '../http/paged-result';
import { CreateProjectRequest, Project, ProjectAccess, ProjectOptions, UpdateProjectRequest } from './project.models';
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
 * Projects of the signed-in user's customers (`/api/projects`).
 * Reads = signal resources (create them in an injection context); writes =
 * Observables. Errors go through errorInterceptor (toast + AppError).
 */
@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/projects`;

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

  /**
   * Whether the Projects feature is enabled for the signed-in user (feature flag of their
   * customers); reloads when `userId()` changes, idle while it is `undefined`.
   */
  access(userId: () => number | undefined): HttpResourceRef<ProjectAccess> {
    return httpResource<ProjectAccess>(() => (userId() === undefined ? undefined : `${this.baseUrl}/access`), {
      defaultValue: { enabled: false },
    });
  }

  /** One-shot access check (route guard). */
  fetchAccess(): Observable<ProjectAccess> {
    return this.http.get<ProjectAccess>(`${this.baseUrl}/access`);
  }

  /** The user's customers and the categories (choices of the project form). */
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
