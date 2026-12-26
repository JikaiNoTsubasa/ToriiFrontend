import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PartyKind } from '../tenancy/tenant.models';
import { TenantService } from '../tenancy/tenant.service';
import {
  AddCustomerMemberRequest,
  AddTenantMemberRequest,
  PARTY_SEGMENTS,
  PartyDetail,
  PartyListItem,
  TenantMember,
  TenantSettings,
  UpdateTenantMemberRequest,
} from './tenant-settings.models';

/**
 * Settings of the current tenant (`/api/t/{slug}/settings/…`, tenant admins and super admins):
 * name, staff members and their roles, teams and customers with their members.
 * Reads = signal resources (create them in an injection context); writes = Observables.
 * Errors go through errorInterceptor (toast + AppError).
 */
@Injectable({ providedIn: 'root' })
export class TenantSettingsService {
  private readonly http = inject(HttpClient);
  private readonly tenants = inject(TenantService);

  private url(path = ''): string {
    return this.tenants.api(`settings${path ? `/${path}` : ''}`);
  }

  private partiesUrl(kind: PartyKind): string {
    return this.url(PARTY_SEGMENTS[kind]);
  }

  // --- General ---

  settings(): HttpResourceRef<TenantSettings | undefined> {
    return httpResource<TenantSettings>(() => this.url());
  }

  rename(name: string): Observable<TenantSettings> {
    return this.http.put<TenantSettings>(this.url(), { name });
  }

  // --- Staff members ---

  members(): HttpResourceRef<TenantMember[]> {
    return httpResource<TenantMember[]>(() => this.url('members'), { defaultValue: [] });
  }

  addMember(request: AddTenantMemberRequest): Observable<TenantMember> {
    return this.http.post<TenantMember>(this.url('members'), request);
  }

  updateMember(id: number, request: UpdateTenantMemberRequest): Observable<TenantMember> {
    return this.http.put<TenantMember>(this.url(`members/${id}`), request);
  }

  removeMember(id: number): Observable<void> {
    return this.http.delete<void>(this.url(`members/${id}`));
  }

  // --- Teams and customers ---

  parties(kind: () => PartyKind): HttpResourceRef<PartyListItem[]> {
    return httpResource<PartyListItem[]>(() => this.partiesUrl(kind()), { defaultValue: [] });
  }

  /** Party details; reloads when `id()` changes. */
  party(kind: () => PartyKind, id: () => number | undefined): HttpResourceRef<PartyDetail | undefined> {
    return httpResource<PartyDetail>(() => {
      const value = id();
      return value === undefined ? undefined : `${this.partiesUrl(kind())}/${value}`;
    });
  }

  createParty(kind: PartyKind, name: string): Observable<PartyDetail> {
    return this.http.post<PartyDetail>(this.partiesUrl(kind), { name });
  }

  renameParty(kind: PartyKind, id: number, name: string): Observable<PartyDetail> {
    return this.http.put<PartyDetail>(`${this.partiesUrl(kind)}/${id}`, { name });
  }

  deleteParty(kind: PartyKind, id: number): Observable<void> {
    return this.http.delete<void>(`${this.partiesUrl(kind)}/${id}`);
  }

  /** Adds an active staff member to a team. */
  addTeamMember(id: number, userId: number): Observable<PartyDetail> {
    return this.http.post<PartyDetail>(`${this.partiesUrl('TEAM')}/${id}/members`, { userId });
  }

  /** Adds a portal user to a customer by email (an unknown email creates the account). */
  addCustomerMember(id: number, request: AddCustomerMemberRequest): Observable<PartyDetail> {
    return this.http.post<PartyDetail>(`${this.partiesUrl('CUSTOMER')}/${id}/members`, request);
  }

  removePartyMember(kind: PartyKind, id: number, userId: number): Observable<PartyDetail> {
    return this.http.delete<PartyDetail>(`${this.partiesUrl(kind)}/${id}/members/${userId}`);
  }
}
