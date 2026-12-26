import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ClipboardService } from '../../core/clipboard/clipboard.service';
import { PagedResult } from '../../core/http/paged-result';
import { NotificationService } from '../../core/notifications/notification.service';
import { Project } from '../../core/services/project.models';
import { ProjectListQuery, ProjectService } from '../../core/services/project.service';
import { TenantService } from '../../core/tenancy/tenant.service';
import {
  nextProjectSort,
  parseProjectSortParams,
  ProjectSort,
  ProjectSortField,
  projectSortParams,
} from '../../core/services/project-sort';
import { Topbar } from '../../layout/topbar/topbar';
import { FilterMenu, FilterOption } from '../../shared/filter-menu/filter-menu';
import { Pagination } from '../../shared/pagination/pagination';
import { RadialMenuService } from '../../shared/radial-menu/radial-menu.service';
import { SidePanelService } from '../../shared/side-panel/side-panel.service';
import { ProjectFormPanel } from './project-form-panel/project-form-panel';

/** Projects per page (the API caps it at 100). */
const PAGE_SIZE = 25;
/** Delay (ms) between the last keystroke and the search request. */
const SEARCH_DEBOUNCE_MS = 300;

/** URL value selecting no value at all (absent = every value). */
const NONE_PARAM = 'none';

/** Positive integer id from a query parameter, `null` otherwise. */
function parseIdParam(value: string | null): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Id selection from a query parameter: absent → `null` (every value), `none`, or `1,4,7`. */
function parseIdSetParam(param: string | null): ReadonlySet<number> | null {
  if (param == null || param === '') return null;
  if (param === NONE_PARAM) return new Set();
  const ids = param.split(',').map((value) => parseIdParam(value.trim()));
  return new Set(ids.filter((id): id is number => id !== null));
}

/** Query parameter of an id selection (`null` = every value, left out of the URL). */
function idSetParam(selected: ReadonlySet<number> | null): string | null {
  if (selected === null) return null;
  if (selected.size === 0) return NONE_PARAM;
  return [...selected].sort((a, b) => a - b).join(',');
}

/** Filter menu options (values are ids as strings). */
function toFilterOptions(items: readonly { id: number; name: string }[]): FilterOption[] {
  return items.map((item) => ({ value: String(item.id), label: item.name }));
}

/** Checked values of a filter menu: every option when nothing narrows the filter. */
function filterSelection(selected: ReadonlySet<number> | null, options: readonly FilterOption[]): ReadonlySet<string> {
  return selected === null ? new Set(options.map((o) => o.value)) : new Set([...selected].map(String));
}

/** Filter menu change → id selection; every option checked = no filter (`null`). */
function toIdSelection(selected: ReadonlySet<string>, options: readonly FilterOption[]): ReadonlySet<number> | null {
  return options.length > 0 && options.every((o) => selected.has(o.value)) ? null : new Set([...selected].map(Number));
}

@Component({
  selector: 'app-projects',
  imports: [Topbar, RouterLink, DatePipe, NgTemplateOutlet, Pagination, FilterMenu],
  templateUrl: './projects.html',
})
export class Projects {
  private readonly service = inject(ProjectService);
  private readonly clipboard = inject(ClipboardService);
  private readonly notifications = inject(NotificationService);
  private readonly radial = inject(RadialMenuService);
  private readonly panel = inject(SidePanelService);
  private readonly router = inject(Router);
  protected readonly tenants = inject(TenantService);

  /** The tenant's customers and categories (form choices and filters). */
  protected readonly options = this.service.options();
  /** Creating, editing and deleting projects is for project managers (R32). */
  protected readonly canManage = computed(() => this.tenants.hasRole('PROJECT_MANAGER'));
  /** A project needs a category. */
  protected readonly canCreate = computed(() => this.canManage() && this.options.value().categories.length > 0);

  // --- Search, filters, sort & page (server-side; kept in the URL: ?q=…&category=…&customer=…&sort=…&dir=…&page=…) ---
  // Read from the URL once; afterwards the signals are the source of truth and are written back.
  private readonly initialParams = inject(ActivatedRoute).snapshot.queryParamMap;
  /** Text typed in the search bar (sent to the API after a short pause). */
  protected readonly searchInput = signal(this.initialParams.get('q') ?? '');
  private readonly search = signal(this.searchInput().trim());
  /** Selected category / customer ids; `null` = every value (no filter). */
  private readonly categoryIds = signal(parseIdSetParam(this.initialParams.get('category')));
  private readonly customerIds = signal(parseIdSetParam(this.initialParams.get('customer')));
  protected readonly page = signal(Math.max(1, parseIdParam(this.initialParams.get('page')) ?? 1));
  protected readonly sort = signal<ProjectSort>(
    parseProjectSortParams(this.initialParams.get('sort'), this.initialParams.get('dir')),
  );
  protected readonly pageSize = PAGE_SIZE;

  // Filter menu options & checked values.
  protected readonly categoryOptions = computed(() => toFilterOptions(this.options.value().categories));
  protected readonly customerOptions = computed(() => toFilterOptions(this.options.value().customers));
  protected readonly selectedCategories = computed(() => filterSelection(this.categoryIds(), this.categoryOptions()));
  protected readonly selectedCustomers = computed(() => filterSelection(this.customerIds(), this.customerOptions()));

  /** API query; none when a filter has nothing selected (nothing can match). */
  private readonly query = computed<ProjectListQuery | undefined>(() => {
    const categoryIds = this.categoryIds();
    const customerIds = this.customerIds();
    return categoryIds?.size === 0 || customerIds?.size === 0
      ? undefined
      : {
          search: this.search(),
          categoryIds: categoryIds && [...categoryIds],
          customerIds: customerIds && [...customerIds],
          page: this.page(),
          pageSize: PAGE_SIZE,
          sort: this.sort(),
        };
  });

  protected readonly projects = this.service.visibleProjects(() => this.query());

  /** Last loaded page, kept on screen while the next one loads (no flicker). */
  private readonly result = linkedSignal<
    { value: PagedResult<Project> | undefined; idle: boolean },
    PagedResult<Project> | undefined
  >({
    source: () => ({ value: this.projects.value(), idle: this.query() === undefined }),
    computation: (source, previous) => (source.idle ? undefined : (source.value ?? previous?.value)),
  });

  protected readonly rows = computed(() => this.result()?.items ?? []);
  protected readonly totalCount = computed(() => this.result()?.totalCount ?? 0);
  /** A filter has nothing selected: no request is sent. */
  protected readonly emptySelection = computed(() => this.query() === undefined);
  protected readonly isFiltered = computed(
    () => this.searchInput().trim() !== '' || this.categoryIds() !== null || this.customerIds() !== null,
  );

  constructor() {
    // Debounced search: the API is queried after a pause in typing (back to page 1).
    effect((onCleanup) => {
      const value = this.searchInput().trim();
      const timer = setTimeout(() => {
        if (value !== untracked(this.search)) {
          this.search.set(value);
          this.page.set(1);
        }
      }, SEARCH_DEBOUNCE_MS);
      onCleanup(() => clearTimeout(timer));
    });

    // Filters & page → URL (replaced, so Back leaves the list instead of undoing filters).
    effect(() => {
      const page = this.page();
      this.router.navigate([], {
        queryParams: {
          q: this.search() || null,
          category: idSetParam(this.categoryIds()),
          customer: idSetParam(this.customerIds()),
          ...projectSortParams(this.sort()),
          page: page > 1 ? page : null,
        },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });

    // A page past the end (e.g. after projects were deleted elsewhere) falls back to the last one.
    effect(() => {
      const result = this.result();
      if (result && result.totalPages > 0 && result.page > result.totalPages) {
        this.page.set(result.totalPages);
      }
    });
  }

  // Filter menus emit sets of ids as strings.
  protected setCategories(selected: ReadonlySet<string>): void {
    this.categoryIds.set(toIdSelection(selected, this.categoryOptions()));
    this.page.set(1);
  }

  protected setCustomers(selected: ReadonlySet<string>): void {
    this.customerIds.set(toIdSelection(selected, this.customerOptions()));
    this.page.set(1);
  }

  protected resetFilters(): void {
    this.searchInput.set('');
    this.search.set('');
    this.categoryIds.set(null);
    this.customerIds.set(null);
    this.page.set(1);
  }

  /** Column header click: sorts by it (or flips the direction), back to page 1. */
  protected sortBy(field: ProjectSortField): void {
    this.sort.update((current) => nextProjectSort(current, field));
    this.page.set(1);
  }

  /** `aria-sort` of a column header. */
  protected ariaSort(field: ProjectSortField): 'ascending' | 'descending' | 'none' {
    const sort = this.sort();
    return sort.field !== field ? 'none' : sort.direction === 'ASC' ? 'ascending' : 'descending';
  }

  protected goToPage(page: number): void {
    this.page.set(page);
  }

  // --- Create / edit (side panel) ---
  protected openCreate(): void {
    this.panel
      .open<Project>(ProjectFormPanel, { title: 'New project', inputs: { options: this.options.value() } })
      .closed.then((created) => {
        if (created) {
          this.notifications.success('Project created', `${created.code} — ${created.name}`);
          this.router.navigate(this.tenants.link('projects', created.code));
        }
      });
  }

  protected openEdit(project: Project): void {
    this.panel
      .open<Project>(ProjectFormPanel, {
        title: 'Edit project',
        subtitle: `${project.code} — ${project.name}`,
        inputs: { options: this.options.value(), project },
      })
      .closed.then((saved) => {
        if (saved) {
          this.notifications.success('Project updated', saved.code);
          this.projects.reload();
        }
      });
  }

  // --- Row actions ---
  protected onContextMenu(event: MouseEvent, project: Project): void {
    this.radial.open(event, [
      {
        label: 'Open',
        icon: 'fas fa-arrow-right',
        run: () => this.router.navigate(this.tenants.link('projects', project.code)),
      },
      ...(this.canManage()
        ? [{ label: 'Edit', icon: 'fas fa-pen', run: () => this.openEdit(project) }]
        : []),
      {
        label: 'Copy code',
        icon: 'fas fa-copy',
        run: () => this.clipboard.copy(project.code, { successTitle: 'Code copied', successDetail: project.code }),
      },
      ...(this.canManage()
        ? [{ label: 'Delete', icon: 'fas fa-trash', color: '#b00020', bg: '#b00020', run: () => this.remove(project) }]
        : []),
    ]);
  }

  private remove(project: Project): void {
    if (!confirm(`Delete project ${project.code} "${project.name}"?`)) {
      return;
    }
    this.service.delete(project.code).subscribe({
      next: () => {
        this.notifications.success('Project deleted', project.code);
        this.projects.reload();
      },
      error: () => {},
    });
  }
}
