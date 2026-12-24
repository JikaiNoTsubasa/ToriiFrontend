import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { PagedResult } from '../http/paged-result';
import { TenantService } from '../tenancy/tenant.service';
import {
  InboundEmail,
  InboundEmailStatus,
  InboundMailbox,
  InboundMailboxRequest,
  InboundMailboxTestResult,
  InboundPollResult,
} from './inbound-mailbox.models';

/**
 * Inbound mailboxes of the current tenant (`/api/t/{slug}/settings/inbound-mailboxes`, tenant
 * admins, TICKETS module): emails read over IMAP become tickets of the target party (R36).
 * Reads = signal resources (create them in an injection context); writes = Observables.
 */
@Injectable({ providedIn: 'root' })
export class InboundMailboxService {
  private readonly http = inject(HttpClient);
  private readonly tenants = inject(TenantService);

  private url(path = ''): string {
    return this.tenants.api(`settings/inbound-mailboxes${path ? `/${path}` : ''}`);
  }

  mailboxes(): HttpResourceRef<InboundMailbox[]> {
    return httpResource<InboundMailbox[]>(() => this.url(), { defaultValue: [] });
  }

  /** Mailbox; reloads when `id()` changes. */
  mailbox(id: () => number | undefined): HttpResourceRef<InboundMailbox | undefined> {
    return httpResource<InboundMailbox>(() => {
      const value = id();
      return value === undefined ? undefined : this.url(String(value));
    });
  }

  create(request: InboundMailboxRequest): Observable<InboundMailbox> {
    return this.http.post<InboundMailbox>(this.url(), request);
  }

  update(id: number, request: InboundMailboxRequest): Observable<InboundMailbox> {
    return this.http.put<InboundMailbox>(this.url(String(id)), request);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(this.url(String(id)));
  }

  /** Signs in with the saved settings and opens the folder. */
  test(id: number): Observable<InboundMailboxTestResult> {
    return this.http.post<InboundMailboxTestResult>(this.url(`${id}/test`), {});
  }

  /** Reads the unread emails now. */
  poll(id: number): Observable<InboundPollResult> {
    return this.http.post<InboundPollResult>(this.url(`${id}/poll`), {});
  }

  /** Emails read from the mailbox, newest first; idle while `query()` is undefined. */
  emails(
    query: () => { id: number; status: InboundEmailStatus | ''; page: number } | undefined,
  ): HttpResourceRef<PagedResult<InboundEmail> | undefined> {
    return httpResource<PagedResult<InboundEmail>>(() => {
      const value = query();
      return value === undefined
        ? undefined
        : { url: this.url(`${value.id}/emails`), params: { page: value.page, ...(value.status ? { status: value.status } : {}) } };
    });
  }

  /** Processes a rejected or failed email again. */
  retry(id: number, emailId: number): Observable<InboundEmail> {
    return this.http.post<InboundEmail>(this.url(`${id}/emails/${emailId}/retry`), {});
  }

  /** Raw email (.eml). */
  raw(id: number, emailId: number): Observable<Blob> {
    return this.http.get(this.url(`${id}/emails/${emailId}/raw`), { responseType: 'blob' });
  }
}
