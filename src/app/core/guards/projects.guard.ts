import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { ProjectService } from '../services/project.service';

/**
 * Restricts the projects routes to users for whom the Projects feature is enabled
 * (flag of one of their customers); the others are redirected home.
 * UI convenience only: the API only exposes projects of customers with the feature enabled.
 */
export const projectsGuard: CanMatchFn = () => {
  const router = inject(Router);
  return inject(ProjectService)
    .fetchAccess()
    .pipe(
      map((access) => (access.enabled ? true : router.createUrlTree(['/']))),
      catchError(() => of(router.createUrlTree(['/']))),
    );
};
