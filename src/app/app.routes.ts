import { Routes } from '@angular/router';
import { adminGuard } from './core/guards/admin.guard';
import { authGuard } from './core/guards/auth.guard';
import { projectsGuard } from './core/guards/projects.guard';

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
    // Singpass returns here (redirect URI registered in the Singpass Developer Portal).
    path: 'auth/singpass/callback',
    loadComponent: () =>
      import('./features/auth/singpass-callback/singpass-callback').then((m) => m.SingpassCallback),
  },
  {
    // Application shell: fixed menu on the left + content on the right.
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        loadComponent: () => import('./features/home/home').then((m) => m.Home),
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.ProfilePage),
      },
      {
        path: 'tickets',
        loadComponent: () =>
          import('./features/tickets/tickets').then((m) => m.Tickets),
      },
      {
        // Dedicated writing page; asks before dropping a started draft.
        path: 'tickets/new',
        loadComponent: () =>
          import('./features/tickets/ticket-create/ticket-create').then((m) => m.TicketCreate),
        canDeactivate: [(page: { canLeave(): boolean }) => page.canLeave()],
      },
      {
        // Ticket details (after `tickets/new`, which must match first); `?channel=` selects a channel.
        path: 'tickets/:number',
        loadComponent: () =>
          import('./features/tickets/ticket-details/ticket-details').then((m) => m.TicketDetails),
        canDeactivate: [(page: { canLeave(): boolean }) => page.canLeave()],
      },
      {
        path: 'projects',
        canMatch: [projectsGuard],
        loadComponent: () => import('./features/projects/projects').then((m) => m.Projects),
      },
      {
        path: 'projects/:code',
        canMatch: [projectsGuard],
        loadComponent: () =>
          import('./features/projects/project-details/project-details').then((m) => m.ProjectDetails),
      },
      {
        path: 'projects/:code/tasks/:taskCode',
        canMatch: [projectsGuard],
        loadComponent: () =>
          import('./features/projects/tasks/task-details/task-details').then((m) => m.TaskDetails),
      },
      {
        // ADMIN-only section; each child = one submenu entry (shell.ts).
        path: 'admin',
        canMatch: [adminGuard],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'customers' },
          {
            path: 'users',
            loadComponent: () => import('./features/admin/users/users').then((m) => m.AdminUsers),
          },
          {
            path: 'account-requests',
            loadComponent: () =>
              import('./features/admin/account-requests/account-requests').then((m) => m.AdminAccountRequests),
          },
          {
            path: 'singpass',
            loadComponent: () => import('./features/admin/singpass/singpass').then((m) => m.AdminSingpass),
          },
          {
            path: 'customers',
            loadComponent: () =>
              import('./features/admin/customers/customers').then((m) => m.AdminCustomers),
          },
          {
            path: 'customers/:id',
            loadComponent: () =>
              import('./features/admin/customer-details/customer-details').then(
                (m) => m.AdminCustomerDetails,
              ),
          },
          {
            path: 'tickets',
            loadComponent: () =>
              import('./features/admin/ticket-config/ticket-config').then((m) => m.AdminTicketConfig),
          },
          {
            path: 'project-categories',
            loadComponent: () =>
              import('./features/admin/project-categories/project-categories').then(
                (m) => m.AdminProjectCategories,
              ),
          },
        ],
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
