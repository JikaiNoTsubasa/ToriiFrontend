import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { AdminAccountRequestService } from '../../core/services/admin-account-request.service';
import { Feature, MeTenant, TenantRole } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { NotificationBell } from '../notification-bell/notification-bell';

/**
 * Side menu entry. An entry with `children` is a section: its sub-entries
 * are shown while the current URL is under `path`.
 */
interface NavItem {
  label: string;
  icon: string;
  path: string;
  /** Active only on the exact path (home). */
  exact?: boolean;
  children?: NavItem[];
  /** Shows the pending account requests count next to the entry. */
  showsAccountRequests?: boolean;
}

/** Platform screens (super admins, above the tenants). */
const PLATFORM_NAV: NavItem = {
  label: 'Platform',
  icon: 'fa fa-server',
  path: '/platform',
  children: [
    { label: 'Organizations', icon: 'fa fa-building', path: '/platform/tenants' },
    { label: 'Users', icon: 'fa fa-users', path: '/platform/users' },
    {
      label: 'Account requests',
      icon: 'fa fa-user-clock',
      path: '/platform/account-requests',
      showsAccountRequests: true,
    },
    { label: 'Cross-org edges', icon: 'fa fa-diagram-project', path: '/platform/edges' },
    { label: 'Audit log', icon: 'fa fa-clipboard-list', path: '/platform/audit-log' },
  ],
};

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NotificationBell],
  templateUrl: './shell.html',
})
export class Shell {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly accountRequests = inject(AdminAccountRequestService);
  protected readonly tenants = inject(TenantService);

  protected readonly user = this.auth.user;

  /** Current URL, used to expand the active section. */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /**
   * Tenant of the menu: the current one, or — outside the tenant routes (profile, platform) —
   * the default one, so its entries stay one click away.
   */
  protected readonly menuTenant = computed(() => this.tenants.current() ?? this.tenants.defaultTenant());

  /** Entries of the menu tenant, filtered by its features and the user's access in it. */
  protected readonly nav = computed(() => {
    const tenant = this.menuTenant();
    const items: NavItem[] = [];
    if (tenant) {
      const base = `/t/${tenant.slug}`;
      const isStaff = tenant.isStaff || this.tenants.isSuperAdmin();
      items.push({ label: 'Home', icon: 'fa fa-home', path: base, exact: true });
      if (tenant.features.includes('TICKETS')) {
        items.push({ label: 'Tickets', icon: 'fa fa-ticket', path: `${base}/tickets` });
      }
      if (tenant.features.includes('PROJECTS') && isStaff) {
        items.push({ label: 'Projects', icon: 'fa fa-folder-open', path: `${base}/projects` });
      }
      const settings = this.settingsNav(base, tenant.roles, tenant.features);
      if (isStaff && settings.length) {
        items.push({ label: 'Settings', icon: 'fa fa-gear', path: `${base}/settings`, children: settings });
      }
    }
    if (this.tenants.isSuperAdmin()) {
      items.push(PLATFORM_NAV);
    }
    return items;
  });

  /** Settings entries the user may open in the tenant (super admins hold every role). */
  private settingsNav(base: string, roles: readonly TenantRole[], features: readonly Feature[]): NavItem[] {
    const items: NavItem[] = [];
    if (roles.includes('TENANT_ADMIN')) {
      items.push(
        { label: 'General', icon: 'fa fa-building', path: `${base}/settings/general` },
        { label: 'Members', icon: 'fa fa-users', path: `${base}/settings/members` },
        { label: 'Teams', icon: 'fa fa-people-group', path: `${base}/settings/teams` },
        { label: 'Customers', icon: 'fa fa-handshake', path: `${base}/settings/customers` },
      );
      if (features.includes('TICKETS')) {
        items.push(
          { label: 'Ticket edges', icon: 'fa fa-diagram-project', path: `${base}/settings/edges` },
          { label: 'Inbound mailboxes', icon: 'fa fa-envelope-open-text', path: `${base}/settings/inbound-mailboxes` },
        );
      }
    }
    if (features.includes('PROJECTS') && (roles.includes('TENANT_ADMIN') || roles.includes('PROJECT_MANAGER'))) {
      items.push({ label: 'Project categories', icon: 'fa fa-tags', path: `${base}/settings/project-categories` });
    }
    return items;
  }

  /** The switcher is only useful with several tenants. */
  protected readonly showSwitcher = computed(() => this.tenants.tenants().length > 1);

  /** Badge of an entry (0 = none); a section shows the total of its children. */
  protected badge(item: NavItem): number {
    if (item.children) {
      return item.children.reduce((total, child) => total + this.badge(child), 0);
    }
    return item.showsAccountRequests ? this.accountRequests.pendingCount() : 0;
  }

  protected isOpen(item: NavItem): boolean {
    const url = this.url();
    return url === item.path || url.startsWith(`${item.path}/`);
  }

  /** Switches tenant, keeping the section when it exists there (tickets, projects…). */
  protected switchTenant(slug: string): void {
    const target = this.tenants.tenants().find((t) => t.slug === slug);
    const current = this.tenants.current();
    if (!target || target.slug === current?.slug) {
      return;
    }
    const section = current ? this.url().split('/')[3]?.split('?')[0] : undefined;
    const keep =
      (section === 'tickets' && target.features.includes('TICKETS')) ||
      (section === 'projects' && target.features.includes('PROJECTS') && (target.isStaff || this.tenants.isSuperAdmin()));
    this.router.navigate(keep ? ['/t', target.slug, section] : ['/t', target.slug]);
  }

  /** Unread notifications of the other tenants (the current one has the bell). */
  protected otherUnread(tenant: MeTenant): number {
    return tenant.slug === this.tenants.current()?.slug ? 0 : tenant.unreadNotifications;
  }

  protected readonly otherUnreadTotal = computed(() =>
    this.tenants.tenants().reduce((total, t) => total + this.otherUnread(t), 0),
  );

  protected goToProfile(): void {
    this.router.navigate(['/profile']);
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
