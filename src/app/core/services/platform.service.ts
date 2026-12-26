import { HttpClient, HttpParams, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PagedResult } from '../http/paged-result';
import { Feature, PartyRef } from '../tenancy/tenant.models';
import {
  AuditLogDetail,
  AuditLogItem,
  AuditLogQuery,
  CreateTenantRequest,
  PlatformTenant,
  UpdateTenantRequest,
} from './platform.models';

/**
 * Platform administration (`/api/platform/…`, super admins only): tenants and their features,
 * parties of a tenant (for cross-tenant edges), audit log. Reads = signal resources (create them
 * in an injection context); writes = Observables. Errors go through errorInterceptor.
 */
@Injectable({ providedIn: 'root' })
export class PlatformService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/platform`;

  // --- Tenants ---

  tenants(query: () => { search: string; page: number; pageSize?: number }): HttpResourceRef<PagedResult<PlatformTenant> | undefined> {
    return httpResource<PagedResult<PlatformTenant>>(() => {
      const { search, page, pageSize } = query();
      return {
        url: `${this.baseUrl}/tenants`,
        params: { page, pageSize: pageSize ?? 25, ...(search ? { search } : {}) },
      };
    });
  }

  createTenant(request: CreateTenantRequest): Observable<PlatformTenant> {
    return this.http.post<PlatformTenant>(`${this.baseUrl}/tenants`, request);
  }

  updateTenant(id: number, request: UpdateTenantRequest): Observable<PlatformTenant> {
    return this.http.put<PlatformTenant>(`${this.baseUrl}/tenants/${id}`, request);
  }

  updateFeatures(id: number, features: Feature[]): Observable<PlatformTenant> {
    return this.http.put<PlatformTenant>(`${this.baseUrl}/tenants/${id}/features`, { features });
  }

  deleteTenant(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/tenants/${id}`);
  }

  /** Teams and customers of a tenant; idle while `tenantId()` is undefined. */
  parties(tenantId: () => number | undefined): HttpResourceRef<PartyRef[]> {
    return httpResource<PartyRef[]>(
      () => {
        const id = tenantId();
        return id === undefined ? undefined : `${this.baseUrl}/tenants/${id}/parties`;
      },
      { defaultValue: [] },
    );
  }

  // --- Audit log ---

  auditLogs(query: () => AuditLogQuery): HttpResourceRef<PagedResult<AuditLogItem> | undefined> {
    return httpResource<PagedResult<AuditLogItem>>(() => ({
      url: `${this.baseUrl}/audit-logs`,
      params: this.auditParams(query()),
    }));
  }

  auditLog(id: number): Observable<AuditLogDetail> {
    return this.http.get<AuditLogDetail>(`${this.baseUrl}/audit-logs/${id}`);
  }

  /** CSV export of the entries matching the filters (capped by the API). */
  exportAuditLogs(query: AuditLogQuery): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/audit-logs/export`, {
      params: this.auditParams({ ...query, page: undefined }),
      responseType: 'blob',
    });
  }

  private auditParams(query: AuditLogQuery): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return params;
  }
}
