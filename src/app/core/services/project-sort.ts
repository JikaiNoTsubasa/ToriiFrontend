import { apiEnum, ApiEnumValue, parseApiEnum } from '../http/api-enum';
import { SORT_DIRECTIONS, SortDirection } from './ticket-sort';

/** Sort columns of the project list — mirror of the backend `ProjectSortField` enum. */
export const PROJECT_SORT_FIELDS = apiEnum('CREATED_AT', 'CODE', 'NAME', 'CATEGORY', 'CUSTOMER', 'CREATED_BY');
export type ProjectSortField = ApiEnumValue<typeof PROJECT_SORT_FIELDS>;

export interface ProjectSort {
  field: ProjectSortField;
  direction: SortDirection;
}

/** Newest first (also the API default). */
export const DEFAULT_PROJECT_SORT: ProjectSort = { field: 'CREATED_AT', direction: 'DESC' };

/** Sort from the `sort` / `dir` query parameters (missing or unknown → newest first). */
export function parseProjectSortParams(sort: string | null | undefined, dir: string | null | undefined): ProjectSort {
  const field = parseApiEnum(PROJECT_SORT_FIELDS, sort);
  if (!field) return DEFAULT_PROJECT_SORT;
  return { field, direction: parseApiEnum(SORT_DIRECTIONS, dir) ?? firstDirection(field) };
}

/** Query parameters of a sort (`null` = the default, left out of the URL). */
export function projectSortParams(sort: ProjectSort): { sort: string | null; dir: string | null } {
  const isDefault = sort.field === DEFAULT_PROJECT_SORT.field && sort.direction === DEFAULT_PROJECT_SORT.direction;
  return isDefault ? { sort: null, dir: null } : { sort: sort.field, dir: sort.direction };
}

/** Header click: the same column flips its direction, another one starts in its natural one. */
export function nextProjectSort(current: ProjectSort, field: ProjectSortField): ProjectSort {
  return current.field === field
    ? { field, direction: current.direction === 'ASC' ? 'DESC' : 'ASC' }
    : { field, direction: firstDirection(field) };
}

/** Dates and codes start with the newest; text starts A → Z. */
function firstDirection(field: ProjectSortField): SortDirection {
  return field === 'CREATED_AT' || field === 'CODE' ? 'DESC' : 'ASC';
}
