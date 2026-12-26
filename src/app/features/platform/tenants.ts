import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NotificationService } from '../../core/notifications/notification.service';
import { PlatformTenant } from '../../core/services/platform.models';
import { PlatformService } from '../../core/services/platform.service';
import { FEATURE_LABELS } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';
import { Topbar } from '../../layout/topbar/topbar';
import { Pagination } from '../../shared/pagination/pagination';
import { RadialMenuService } from '../../shared/radial-menu/radial-menu.service';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { TenantFormPanel } from './tenant-form-panel';

const PAGE_SIZE = 25;

/** Organizations of the platform (super admins): create, edit, modules, delete, open. */
@Component({
  selector: 'app-platform-tenants',
  imports: [Topbar, DatePipe, Pagination],
  template: `
    <app-topbar heading="Organizations">
      <span class="text-muted">{{ totalCount() }} organization{{ totalCount() > 1 ? 's' : '' }}</span>
      <button class="btn" type="button" (click)="openCreate()">+ New organization</button>
    </app-topbar>

    <div class="page">
      <div class="panel">
        <input class="settings-search" type="search" placeholder="Search by name or identifier" [value]="search()" (input)="onSearch($any($event.target).value)" />
        <table class="table table--clickable">
          <thead>
            <tr><th>Name</th><th>Identifier</th><th>Modules</th><th class="table__num">Members</th><th>Status</th><th>Created</th><th></th></tr>
          </thead>
          <tbody>
            @for (tenant of rows(); track tenant.id) {
              <tr [class.table__row--muted]="!tenant.isActive" (click)="open(tenant)" (contextmenu)="onContextMenu($event, tenant)">
                <td>{{ tenant.name }}</td>
                <td class="table__code">{{ tenant.slug }}</td>
                <td>
                  @for (feature of tenant.features; track feature) {
                    <span class="badge badge--done">{{ featureLabels[feature] }}</span>
                  } @empty {
                    <span class="text-muted">—</span>
                  }
                </td>
                <td class="table__num">{{ tenant.memberCount }}</td>
                <td>
                  <span class="badge" [class.badge--done]="tenant.isActive" [class.badge--cancelled]="!tenant.isActive">
                    {{ tenant.isActive ? 'Active' : 'Disabled' }}
                  </span>
                </td>
                <td class="text-muted">{{ tenant.createdAt | date: 'MMM d, y' }}</td>
                <td class="table__actions">
                  <button class="btn btn--ghost btn--sm" type="button" (click)="$event.stopPropagation(); openEdit(tenant)">
                    <i class="fas fa-pen"></i> Edit
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td class="table__empty" colspan="7">{{ result.isLoading() ? 'Loading…' : 'No organization.' }}</td></tr>
            }
          </tbody>
        </table>
        <app-pagination [page]="page()" [pageSize]="pageSize" [totalCount]="totalCount()" itemLabel="organization" (pageChange)="page.set($event)" />
      </div>
    </div>
  `,
})
export class PlatformTenants {
  private readonly service = inject(PlatformService);
  private readonly tenants = inject(TenantService);
  private readonly notifications = inject(NotificationService);
  private readonly radial = inject(RadialMenuService);
  private readonly panel = inject(SidePanelService);
  private readonly router = inject(Router);

  protected readonly featureLabels = FEATURE_LABELS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly result = this.service.tenants(() => ({ search: this.search().trim(), page: this.page(), pageSize: PAGE_SIZE }));
  protected readonly rows = computed(() => this.result.value()?.items ?? []);
  protected readonly totalCount = computed(() => this.result.value()?.totalCount ?? 0);

  protected onSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
  }

  /** Enters the organization (super admins reach every tenant). */
  protected open(tenant: PlatformTenant): void {
    this.router.navigate(['/t', tenant.slug]);
  }

  protected openCreate(): void {
    this.panel.open<PlatformTenant>(TenantFormPanel, { title: 'New organization' }).closed.then((created) => {
      if (created) {
        this.notifications.success('Organization created', created.name);
        this.afterChange();
      }
    });
  }

  protected openEdit(tenant: PlatformTenant): void {
    this.panel
      .open<PlatformTenant>(TenantFormPanel, { title: 'Edit organization', subtitle: tenant.slug, inputs: { tenant } })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Organization updated', saved.name);
          this.afterChange();
        }
      });
  }

  protected onContextMenu(event: MouseEvent, tenant: PlatformTenant): void {
    this.radial.open(event, [
      { label: 'Open', icon: 'fas fa-arrow-right', run: () => this.open(tenant) },
      { label: 'Edit', icon: 'fas fa-pen', run: () => this.openEdit(tenant) },
      { label: 'Delete', icon: 'fas fa-trash', color: '#b00020', bg: '#b00020', run: () => this.remove(tenant) },
    ]);
  }

  private remove(tenant: PlatformTenant): void {
    const typed = prompt(`Delete the organization "${tenant.name}"? Its members lose access to it. Type its identifier to confirm:`);
    if (typed !== tenant.slug) {
      return;
    }
    this.service.deleteTenant(tenant.id).subscribe({
      next: () => {
        this.notifications.success('Organization deleted', tenant.name);
        this.afterChange();
      },
      error: () => {},
    });
  }

  /** Reloads the list and the menu (tenant switcher, features). */
  private afterChange(): void {
    this.result.reload();
    this.tenants.reload().subscribe({ error: () => {} });
  }
}
