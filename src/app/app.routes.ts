import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import {
  featureGuard,
  homeRedirectGuard,
  staffGuard,
  superAdminGuard,
  tenantGuard,
} from './core/guards/tenant.guards';

/** Pages that ask before dropping a started draft. */
const confirmLeave = (page: { canLeave(): boolean }) => page.canLeave();

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'register',
    loadComponent: () =>
      import('./features/auth/register/register').then((m) => m.Register),
  },
  {
    // Application shell: fixed menu on the left + content on the right.
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    children: [
      {
        // Lands on the last tenant used; without any tenant, the "no organization" page.
        path: '',
        pathMatch: 'full',
        canActivate: [homeRedirectGuard],
        loadComponent: () =>
          import('./features/no-organization/no-organization').then((m) => m.NoOrganization),
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.ProfilePage),
      },
      {
        // Platform screens (super admins only, above the tenants); each child = one menu entry (shell.ts).
        path: 'platform',
        canMatch: [superAdminGuard],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'users' },
          {
            path: 'users',
            loadComponent: () => import('./features/admin/users/users').then((m) => m.AdminUsers),
          },
          {
            path: 'account-requests',
            loadComponent: () =>
              import('./features/admin/account-requests/account-requests').then((m) => m.AdminAccountRequests),
          },
        ],
      },
      {
        // Everything of one tenant (organization): /t/{slug}/…
        path: 't/:tenant',
        canActivate: [tenantGuard],
        children: [
          {
            path: '',
            loadComponent: () => import('./features/home/home').then((m) => m.Home),
          },
          {
            path: 'tickets',
            canActivate: [featureGuard('TICKETS')],
            loadComponent: () =>
              import('./features/tickets/tickets').then((m) => m.Tickets),
          },
          {
            // Dedicated writing page.
            path: 'tickets/new',
            canActivate: [featureGuard('TICKETS')],
            loadComponent: () =>
              import('./features/tickets/ticket-create/ticket-create').then((m) => m.TicketCreate),
            canDeactivate: [confirmLeave],
          },
          {
            // Ticket details by the tenant's number (after `tickets/new`); `?channel=` selects a channel.
            path: 'tickets/:number',
            canActivate: [featureGuard('TICKETS')],
            loadComponent: () =>
              import('./features/tickets/ticket-details/ticket-details').then((m) => m.TicketDetails),
            canDeactivate: [confirmLeave],
          },
          {
            path: 'projects',
            canActivate: [featureGuard('PROJECTS'), staffGuard],
            loadComponent: () => import('./features/projects/projects').then((m) => m.Projects),
          },
          {
            path: 'projects/:code',
            canActivate: [featureGuard('PROJECTS'), staffGuard],
            loadComponent: () =>
              import('./features/projects/project-details/project-details').then((m) => m.ProjectDetails),
          },
          {
            path: 'projects/:code/tasks/:taskCode',
            canActivate: [featureGuard('PROJECTS'), staffGuard],
            loadComponent: () =>
              import('./features/projects/tasks/task-details/task-details').then((m) => m.TaskDetails),
          },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
