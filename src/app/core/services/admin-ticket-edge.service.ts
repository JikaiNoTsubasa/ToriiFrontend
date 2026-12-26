import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TenantService } from '../tenancy/tenant.service';
import { TicketEdge } from './admin-ticket-edge.models';

/**
 * Ticket edges (R26): of the current tenant (`/api/t/{slug}/settings/edges`, tenant admins:
 * intra-tenant ones managed, cross-tenant ones listed read-only), or the cross-tenant ones of the
 * platform (`/api/platform/edges`, super admins) when built with `platform = true`.
 * Reads = signal resources (create them in an injection context); writes = Observables.
 */
@Injectable({ providedIn: 'root' })
export class AdminTicketEdgeService {
  private readonly http = inject(HttpClient);
  private readonly tenants = inject(TenantService);

  private url(platform: boolean): string {
    return platform ? `${environment.apiUrl}/platform/edges` : this.tenants.api('settings/edges');
  }

  /** Edges of the tenant, or of the platform while `platform()` is true. */
  edges(platform: () => boolean = () => false): HttpResourceRef<TicketEdge[]> {
    return httpResource<TicketEdge[]>(() => this.url(platform()), { defaultValue: [] });
  }

  create(sourcePartyId: number, targetPartyId: number, platform = false): Observable<TicketEdge> {
    return this.http.post<TicketEdge>(this.url(platform), { sourcePartyId, targetPartyId });
  }

  setActive(id: number, isActive: boolean, platform = false): Observable<TicketEdge> {
    return this.http.put<TicketEdge>(`${this.url(platform)}/${id}`, { isActive });
  }

  delete(id: number, platform = false): Observable<void> {
    return this.http.delete<void>(`${this.url(platform)}/${id}`);
  }
}
