import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { Feature, TenantRole } from '../tenancy/tenant.models';
import { TenantService } from '../tenancy/tenant.service';

/**
 * Enters the tenant of the `/t/:tenant` route (`/api/me` loaded first); an unknown or unreachable
 * tenant sends back home. UI convenience: the API checks the access on every call (404).
 */
export const tenantGuard: CanActivateFn = async (route: ActivatedRouteSnapshot) => {
  const tenants = inject(TenantService);
  const router = inject(Router);
  try {
    await tenants.ensureLoaded();
  } catch {
    return router.createUrlTree(['/login']);
  }
  return tenants.enter(route.paramMap.get('tenant') ?? '') ? true : router.createUrlTree(['/']);
};

/**
 * Root route: lands on the last tenant used (or the first one); without any tenant, lets the
 * "no organization" page show (super admins go to the platform screens instead).
 */
export const homeRedirectGuard: CanActivateFn = async () => {
  const tenants = inject(TenantService);
  const router = inject(Router);
  try {
    await tenants.ensureLoaded();
  } catch {
    return router.createUrlTree(['/login']);
  }
  const target = tenants.defaultTenant();
  if (target) {
    return router.createUrlTree(['/t', target.slug]);
  }
  return tenants.isSuperAdmin() ? router.createUrlTree(['/platform']) : true;
};

/** The current tenant has the feature (module routes); otherwise back to the tenant's home. */
export function featureGuard(feature: Feature): CanActivateFn {
  return () => {
    const tenants = inject(TenantService);
    return tenants.hasFeature(feature) ? true : inject(Router).createUrlTree(tenants.link());
  };
}

/** Staff members (and super admins) only: portal users go back to the tenant's home. */
export const staffGuard: CanActivateFn = () => {
  const tenants = inject(TenantService);
  return tenants.isStaff() ? true : inject(Router).createUrlTree(tenants.link());
};

/** One of the tenant roles (super admins hold them all). */
export function tenantRoleGuard(...roles: TenantRole[]): CanActivateFn {
  return () => {
    const tenants = inject(TenantService);
    return roles.some((r) => tenants.hasRole(r)) ? true : inject(Router).createUrlTree(tenants.link());
  };
}

/**
 * Platform screens: super admins only (the user is rehydrated by the app initializer before the
 * first navigation). UI convenience: the API checks `SUPER_ADMIN` on every call.
 */
export const superAdminGuard: CanMatchFn = () =>
  inject(AuthService).isSuperAdmin() ? true : inject(Router).createUrlTree(['/']);
