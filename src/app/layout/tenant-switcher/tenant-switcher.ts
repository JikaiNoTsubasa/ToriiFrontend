import { Component, computed, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MeTenant, TENANT_ROLE_LABELS } from '../../core/tenancy/tenant.models';
import { TenantService } from '../../core/tenancy/tenant.service';

/** Above this many organizations, the list gets a search field. */
const SEARCH_THRESHOLD = 6;

/** Muted tones of the organization tiles, picked from the slug (stable per organization). */
const TILE_COLORS = ['#bc002d', '#1d4ed8', '#047857', '#7c3aed', '#b45309', '#0e7490', '#be185d', '#4d7c0f'];

/**
 * Organization block of the side menu: the menu tenant (tile with initials, name, the user's
 * role in it) and, with several organizations, a dropdown to switch — unread counts of the other
 * organizations, search when there are many, link to the platform list for super admins.
 * Emits the chosen slug; the shell decides where to navigate.
 *
 * Keyboard: Enter / Space / ↓ open; in the list ↓ ↑ move, Enter picks, Escape closes.
 */
@Component({
  selector: 'app-tenant-switcher',
  imports: [RouterLink, NgTemplateOutlet],
  host: {
    class: 'tenant-switcher',
    '[class.tenant-switcher--open]': 'open()',
    '(document:click)': 'closeOnOutsideClick($event)',
    '(keydown.escape)': 'close(true)',
  },
  template: `
    @if (menuTenant(); as current) {
      @if (canSwitch()) {
        <button
          #toggle
          class="tenant-switcher__current"
          type="button"
          aria-haspopup="listbox"
          [attr.aria-expanded]="open()"
          (click)="toggleOpen()"
          (keydown.arrowdown)="openList($event)"
        >
          <ng-container *ngTemplateOutlet="tile; context: { $implicit: current }" />
          <span class="tenant-switcher__text">
            <span class="tenant-switcher__name">{{ current.name }}</span>
            <span class="tenant-switcher__role">{{ roleOf(current) }}</span>
          </span>
          @if (otherUnreadTotal(); as count) {
            <span class="sidebar__badge" [attr.aria-label]="count + ' unread in other organizations'">{{ count }}</span>
          }
          <i class="fas fa-angle-down tenant-switcher__chevron"></i>
        </button>
      } @else {
        <div class="tenant-switcher__current tenant-switcher__current--static">
          <ng-container *ngTemplateOutlet="tile; context: { $implicit: current }" />
          <span class="tenant-switcher__text">
            <span class="tenant-switcher__name" [title]="current.name">{{ current.name }}</span>
            <span class="tenant-switcher__role">{{ roleOf(current) }}</span>
          </span>
        </div>
      }
    }

    @if (open()) {
      <div class="tenant-switcher__menu" (keydown)="onListKeydown($event)">
        <div class="tenant-switcher__menu-title">Switch organization</div>
        @if (showSearch()) {
          <div class="tenant-switcher__search">
            <i class="fas fa-magnifying-glass"></i>
            <input
              #search
              type="search"
              placeholder="Find an organization"
              aria-label="Find an organization"
              [value]="query()"
              (input)="query.set($any($event.target).value)"
            />
          </div>
        }
        <div class="tenant-switcher__list" role="listbox" aria-label="Organizations">
          @for (t of visible(); track t.slug) {
            <button
              class="tenant-switcher__option"
              type="button"
              role="option"
              [class.tenant-switcher__option--current]="t.slug === menuTenant()?.slug"
              [class.tenant-switcher__option--disabled]="!t.isActive"
              [attr.aria-selected]="t.slug === menuTenant()?.slug"
              (click)="pick(t)"
            >
              <ng-container *ngTemplateOutlet="tile; context: { $implicit: t }" />
              <span class="tenant-switcher__text">
                <span class="tenant-switcher__name">{{ t.name }}</span>
                <span class="tenant-switcher__role">
                  {{ roleOf(t) }}
                  @if (!t.isActive) {
                    · disabled
                  }
                </span>
              </span>
              @if (otherUnread(t); as count) {
                <span class="sidebar__badge" [attr.aria-label]="count + ' unread'">{{ count }}</span>
              }
              @if (t.slug === menuTenant()?.slug) {
                <i class="fas fa-check tenant-switcher__check"></i>
              }
            </button>
          } @empty {
            <div class="tenant-switcher__empty">No organization matches.</div>
          }
        </div>
        @if (tenants.isSuperAdmin()) {
          <a class="tenant-switcher__footer" routerLink="/platform/tenants" (click)="close()">
            <i class="fas fa-building"></i> Manage organizations
          </a>
        }
      </div>
    }

    <ng-template #tile let-t>
      <span class="tenant-switcher__tile" [style.background]="colorOf(t)" aria-hidden="true">{{ initials(t) }}</span>
    </ng-template>
  `,
})
export class TenantSwitcher {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly tenants = inject(TenantService);

  /** Slug of the organization picked (another one than the menu tenant). */
  readonly selected = output<string>();

  private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>('toggle');
  private readonly search = viewChild<ElementRef<HTMLInputElement>>('search');

  protected readonly open = signal(false);
  protected readonly query = signal('');

  /** The current tenant, or — outside the tenant routes — the default one. */
  protected readonly menuTenant = computed(() => this.tenants.current() ?? this.tenants.defaultTenant());
  protected readonly canSwitch = computed(() => this.tenants.tenants().length > 1);
  protected readonly showSearch = computed(() => this.tenants.tenants().length > SEARCH_THRESHOLD);

  protected readonly visible = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.tenants
      .tenants()
      .filter((t) => !query || t.name.toLowerCase().includes(query) || t.slug.includes(query));
  });

  protected readonly otherUnreadTotal = computed(() =>
    this.tenants.tenants().reduce((total, t) => total + this.otherUnread(t), 0),
  );

  /** Unread notifications of another organization (the current one shows them in the bell). */
  protected otherUnread(tenant: MeTenant): number {
    return tenant.slug === this.tenants.current()?.slug ? 0 : tenant.unreadNotifications;
  }

  /** What the user is in the organization: highest role, staff member or portal user. */
  protected roleOf(tenant: MeTenant): string {
    if (tenant.roles.includes('TENANT_ADMIN')) {
      return this.tenants.isSuperAdmin() && !tenant.isStaff ? 'Super admin' : TENANT_ROLE_LABELS.TENANT_ADMIN;
    }
    if (tenant.roles.includes('PROJECT_MANAGER')) {
      return TENANT_ROLE_LABELS.PROJECT_MANAGER;
    }
    if (tenant.isStaff) {
      return 'Member';
    }
    return this.tenants.isSuperAdmin() ? 'Super admin' : 'Customer portal';
  }

  /** Up to two initials of the name ("Acme Corp" → "AC", "Torii" → "TO"). */
  protected initials(tenant: MeTenant): string {
    const words = tenant.name.trim().split(/\s+/).filter(Boolean);
    const letters = words.length > 1 ? words[0][0] + words[1][0] : tenant.name.slice(0, 2);
    return letters.toUpperCase();
  }

  protected colorOf(tenant: MeTenant): string {
    let hash = 0;
    for (const char of tenant.slug) {
      hash = (hash * 31 + char.charCodeAt(0)) | 0;
    }
    return TILE_COLORS[Math.abs(hash) % TILE_COLORS.length];
  }

  protected toggleOpen(): void {
    if (this.open()) {
      this.close();
    } else {
      this.openList();
    }
  }

  protected openList(event?: Event): void {
    event?.preventDefault();
    this.query.set('');
    this.open.set(true);
    // Focus the search field, or the current organization of the list.
    setTimeout(() => {
      const search = this.search()?.nativeElement;
      if (search) {
        search.focus();
      } else {
        this.options().find((o) => o.classList.contains('tenant-switcher__option--current'))?.focus() ?? this.options()[0]?.focus();
      }
    });
  }

  protected close(restoreFocus = false): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    if (restoreFocus) {
      this.toggle()?.nativeElement.focus();
    }
  }

  protected pick(tenant: MeTenant): void {
    this.close();
    if (tenant.slug !== this.menuTenant()?.slug || !this.tenants.current()) {
      this.selected.emit(tenant.slug);
    }
  }

  /** ↓ / ↑ move between the search field and the options. */
  protected onListKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    event.preventDefault();
    const items: HTMLElement[] = [...(this.search() ? [this.search()!.nativeElement] : []), ...this.options()];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? Math.min(index + 1, items.length - 1) : Math.max(index - 1, 0);
    items[next]?.focus();
  }

  protected closeOnOutsideClick(event: MouseEvent): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  private options(): HTMLElement[] {
    return [...this.host.nativeElement.querySelectorAll<HTMLElement>('.tenant-switcher__option')];
  }
}
