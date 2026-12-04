import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ProjectCategory } from './admin-project-category.models';

/**
 * Global project categories (`/api/admin/project-categories`, ADMIN only).
 * Reads = signal resources (create them in an injection context); writes =
 * Observables. Errors go through errorInterceptor (toast + AppError).
 */
@Injectable({ providedIn: 'root' })
export class AdminProjectCategoryService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/admin/project-categories`;

  categories(): HttpResourceRef<ProjectCategory[]> {
    return httpResource<ProjectCategory[]>(() => this.baseUrl, { defaultValue: [] });
  }

  create(name: string): Observable<ProjectCategory> {
    return this.http.post<ProjectCategory>(this.baseUrl, { name });
  }

  rename(id: number, name: string): Observable<ProjectCategory> {
    return this.http.put<ProjectCategory>(`${this.baseUrl}/${id}`, { name });
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
