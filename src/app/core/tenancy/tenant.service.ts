import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom, Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';
import { skipErrorNotification } from '../http/problem-details';
import { Feature, Me, MeTenant, TenantRole } from './tenant.models';

/** Last tenant used, to come back to it (per browser). */
const LAST_TENANT_KEY = 'torii.lastTenant';

/**
 * Tenants the signed-in user can reach (`GET /api/me`) and the current one — the tenant of the
 * `/t/:tenant` route, entered by `tenantGuard`. Tenant-scoped services build their URLs with
 * {@link api} and components their links with {@link link}: each browser tab runs its own app,
 * so two tabs can stay on two tenants.
 */
@Injectable({ providedIn: 'root' })
export class TenantService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly _me = signal<Me | null>(null);
  readonly me = this._me.asReadonly();
  readonly tenants = computed(() => this._me()?.tenants ?? []);
  readonly isSuperAdmin = computed(() => this._me()?.isSuperAdmin ?? this.auth.user()?.isSuperAdmin ?? false);

  private readonly _slug = signal<string | null>(null);
  /** The current tenant (null outside the tenant routes). */
  readonly current = computed(() => this.tenants().find((t) => t.slug === this._slug()) ?? null);
  readonly slug = computed(() => this.current()?.slug ?? null);

  /** Staff member of the current tenant, or super admin (staff screens: projects, settings…). */
  readonly isStaff = computed(() => !!this.current() && (this.current()!.isStaff || this.isSuperAdmin()));
  /** Can open the tenant settings. */
  readonly isTenantAdmin = computed(() => this.hasRole('TENANT_ADMIN'));

  private loading: Promise<Me> | null = null;

  constructor() {
    // Signed out: forget everything about the previous user.
    effect(() => {
      if (!this.auth.isAuthenticated()) {
        this._me.set(null);
        this._slug.set(null);
        this.loading = null;
      }
    });
  }

  /** Reloads `/api/me` (after a change of memberships, features, roles…). */
  reload(): Observable<Me> {
    return this.http
      .get<Me>(`${environment.apiUrl}/me`, skipErrorNotification())
      .pipe(tap((me) => this._me.set(me)));
  }

  /** `/api/me`, loaded once (guards). */
  ensureLoaded(): Promise<Me> {
    const me = this._me();
    if (me) {
      return Promise.resolve(me);
    }
    this.loading ??= firstValueFrom(this.reload()).finally(() => (this.loading = null));
    return this.loading;
  }

  /** Enters a tenant the user can reach (false otherwise). */
  enter(slug: string): boolean {
    const tenant = this.tenants().find((t) => t.slug === slug.toLowerCase());
    if (!tenant) {
      return false;
    }
    this._slug.set(tenant.slug);
    try {
      localStorage.setItem(LAST_TENANT_KEY, tenant.slug);
    } catch {
      // Storage unavailable: no memory of the last tenant.
    }
    return true;
  }

  /** Where to land: the last tenant used when still reachable, else the first one. */
  defaultTenant(): MeTenant | null {
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_TENANT_KEY);
    } catch {
      // Ignored.
    }
    const tenants = this.tenants();
    return tenants.find((t) => t.slug === last) ?? tenants[0] ?? null;
  }

  hasFeature(feature: Feature): boolean {
    return this.current()?.features.includes(feature) ?? false;
  }

  hasRole(role: TenantRole): boolean {
    return this.current()?.roles.includes(role) ?? false;
  }

  /** API URL of the current tenant: `api('tickets/T26000001')` → `/api/t/{slug}/tickets/T26000001`. */
  api(path = ''): string {
    const slug = this.slug();
    if (!slug) {
      throw new Error('No current tenant.');
    }
    return `${environment.apiUrl}/t/${slug}${path ? `/${path}` : ''}`;
  }

  /** Router link inside the current tenant: `link('tickets', number)` → `['/t', slug, 'tickets', number]`. */
  link(...segments: (string | number)[]): (string | number)[] {
    return ['/t', this.slug() ?? '', ...segments];
  }

  /** Updates the unread count of a tenant (shown in the switcher). */
  setUnread(slug: string, count: number): void {
    this._me.update((me) =>
      me
        ? { ...me, tenants: me.tenants.map((t) => (t.slug === slug ? { ...t, unreadNotifications: count } : t)) }
        : me,
    );
  }
}
