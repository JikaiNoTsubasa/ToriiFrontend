import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { AdminAccountRequestService } from '../../core/services/admin-account-request.service';
import { ProjectService } from '../../core/services/project.service';
import { NotificationBell } from '../notification-bell/notification-bell';

/**
 * Side menu entry. An entry with `children` is a section: its sub-entries
 * are shown while the current URL is under `path`.
 */
interface NavItem {
  label: string;
  icon: string;
  path: string;
  /** Visible to ADMINs only (the route must be guarded too). */
  adminOnly?: boolean;
  /** Visible only when the Projects feature is enabled for one of the user's customers. */
  requiresProjects?: boolean;
  children?: NavItem[];
  /** Shows the pending account requests count next to the entry. */
  showsAccountRequests?: boolean;
}

const NAV: NavItem[] = [
  { label: 'Home', icon: 'fa fa-home', path: '/' },
  { label: 'Tickets', icon: 'fa fa-ticket', path: '/tickets' },
  { label: 'Projects', icon: 'fa fa-folder-open', path: '/projects', requiresProjects: true },
  {
    label: 'Administration',
    icon: 'fa fa-gear',
    path: '/admin',
    adminOnly: true,
    children: [
      { label: 'Users', icon: 'fa fa-users', path: '/admin/users' },
      {
        label: 'Account requests',
        icon: 'fa fa-user-clock',
        path: '/admin/account-requests',
        showsAccountRequests: true,
      },
      { label: 'Singpass', icon: 'fa fa-id-card', path: '/admin/singpass' },
      { label: 'Customers', icon: 'fa fa-building', path: '/admin/customers' },
      { label: 'Tickets', icon: 'fa fa-ticket', path: '/admin/tickets' },
      { label: 'Project categories', icon: 'fa fa-tags', path: '/admin/project-categories' },
    ],
  },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NotificationBell],
  templateUrl: './shell.html',
})
export class Shell {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly accountRequests = inject(AdminAccountRequestService);

  protected readonly user = this.auth.user;

  /** Projects feature flag of the signed-in user's customers. */
  private readonly projectAccess = inject(ProjectService).access(() => this.user()?.id);

  /** Current URL, used to expand the active section. */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Menu filtered by the signed-in user's role and feature flags. */
  protected readonly nav = computed(() => {
    const isAdmin = this.auth.isAdmin();
    const projectsEnabled = this.projectAccess.value().enabled;
    return NAV.filter((item) => (!item.adminOnly || isAdmin) && (!item.requiresProjects || projectsEnabled));
  });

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

  protected goToProfile(): void {
    this.router.navigate(['/profile']);
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
