/** Mirror of `ProjectCategoryDto` (Torii.Api.Dtos); `projectCount` = live projects using it. */
export interface ProjectCategory {
  id: number;
  name: string;
  projectCount: number;
  createdAt: string;
  updatedAt: string | null;
}
