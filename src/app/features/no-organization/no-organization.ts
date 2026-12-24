import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Topbar } from '../../layout/topbar/topbar';

/**
 * Landing page of a signed-in user who belongs to no organization yet (approved account, not
 * added by any tenant admin): nothing to show but the profile.
 */
@Component({
  selector: 'app-no-organization',
  imports: [Topbar, RouterLink],
  template: `
    <app-topbar heading="Welcome" />
    <div class="page">
      <div class="panel empty-state">
        <i class="fas fa-building-circle-exclamation" aria-hidden="true"></i>
        <h2>You do not belong to any organization yet</h2>
        <p class="text-muted">
          Your account {{ user()?.email }} is ready. An administrator of your organization has to
          add you before you can see its tickets and projects.
        </p>
        <a class="btn btn--secondary" routerLink="/profile">Open your profile</a>
      </div>
    </div>
  `,
})
export class NoOrganization {
  protected readonly user = inject(AuthService).user;
}
