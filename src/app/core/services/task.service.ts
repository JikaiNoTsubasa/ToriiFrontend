import { HttpClient, httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { TenantService } from '../tenancy/tenant.service';
import {
  CreateTaskRequest,
  TaskActivity,
  TaskCategory,
  TaskComment,
  TaskDetails,
  TaskFile,
  TaskFolder,
  TaskListItem,
  TaskProgress,
  TaskStatus,
  TicketTaskLink,
  TimeBookingResult,
  TimeEntry,
  TimeEntryRequest,
  UpdateTaskRequest,
} from './task.models';
import { UserRef } from './ticket.models';

/**
 * Tasks of a project of the current tenant (`/api/t/{slug}/projects/{code}/…`): tree, categories, time, discussion, files,
 * history. Reads = signal resources (create them in an injection context); writes =
 * Observables. Errors go through errorInterceptor (toast + AppError).
 */
@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly http = inject(HttpClient);
  private readonly tenants = inject(TenantService);

  private get baseUrl(): string {
    return this.tenants.api('projects');
  }

  private projectUrl(projectCode: string): string {
    return `${this.baseUrl}/${encodeURIComponent(projectCode)}`;
  }

  private taskUrl(projectCode: string, taskCode: string): string {
    return `${this.projectUrl(projectCode)}/tasks/${encodeURIComponent(taskCode)}`;
  }

  /** Every live task of the project, flat; reloads when `projectCode()` changes. */
  tasks(projectCode: () => string | undefined): HttpResourceRef<TaskListItem[]> {
    return httpResource<TaskListItem[]>(
      () => {
        const code = projectCode();
        return code ? `${this.projectUrl(code)}/tasks` : undefined;
      },
      { defaultValue: [] },
    );
  }

  /** Task details; idle while either code is `undefined`. */
  task(
    projectCode: () => string | undefined,
    taskCode: () => string | undefined,
  ): HttpResourceRef<TaskDetails | undefined> {
    return httpResource<TaskDetails>(() => {
      const project = projectCode();
      const task = taskCode();
      return project && task ? this.taskUrl(project, task) : undefined;
    });
  }

  /**
   * Task side of a ticket of the tenant (staff members with PROJECTS only); reloads when
   * `ticketNumber()` changes.
   */
  ticketTask(ticketNumber: () => string | undefined): HttpResourceRef<TicketTaskLink | undefined> {
    return httpResource<TicketTaskLink>(() => {
      const number = ticketNumber();
      return number && this.tenants.hasFeature('PROJECTS') && this.tenants.isStaff()
        ? this.tenants.api(`tickets/${encodeURIComponent(number)}/task`)
        : undefined;
    });
  }

  /** One-shot task details (e.g. to edit a task from the list). */
  get(projectCode: string, taskCode: string): Observable<TaskDetails> {
    return this.http.get<TaskDetails>(this.taskUrl(projectCode, taskCode));
  }

  /** Users who can be made responsible (active staff members of the tenant). */
  members(projectCode: () => string | undefined): HttpResourceRef<UserRef[]> {
    return httpResource<UserRef[]>(
      () => {
        const code = projectCode();
        return code ? `${this.projectUrl(code)}/members` : undefined;
      },
      { defaultValue: [] },
    );
  }

  categories(projectCode: () => string | undefined): HttpResourceRef<TaskCategory[]> {
    return httpResource<TaskCategory[]>(
      () => {
        const code = projectCode();
        return code ? `${this.projectUrl(code)}/task-categories` : undefined;
      },
      { defaultValue: [] },
    );
  }

  createCategory(projectCode: string, name: string): Observable<TaskCategory> {
    return this.http.post<TaskCategory>(`${this.projectUrl(projectCode)}/task-categories`, {
      name,
    });
  }

  renameCategory(projectCode: string, id: number, name: string): Observable<TaskCategory> {
    return this.http.put<TaskCategory>(`${this.projectUrl(projectCode)}/task-categories/${id}`, {
      name,
    });
  }

  deleteCategory(projectCode: string, id: number): Observable<void> {
    return this.http.delete<void>(`${this.projectUrl(projectCode)}/task-categories/${id}`);
  }

  create(projectCode: string, request: CreateTaskRequest): Observable<TaskDetails> {
    return this.http.post<TaskDetails>(`${this.projectUrl(projectCode)}/tasks`, request);
  }

  update(
    projectCode: string,
    taskCode: string,
    request: UpdateTaskRequest,
  ): Observable<TaskDetails> {
    return this.http.put<TaskDetails>(this.taskUrl(projectCode, taskCode), request);
  }

  updateStatus(
    projectCode: string,
    taskCode: string,
    status: TaskStatus,
  ): Observable<TaskListItem> {
    return this.http.put<TaskListItem>(`${this.taskUrl(projectCode, taskCode)}/status`, { status });
  }

  /**
   * Moves a task under `parentCode`, or to the root in `folderId` (`null` = no folder; ignored
   * for a subtask), at `position` among its new siblings.
   */
  move(
    projectCode: string,
    taskCode: string,
    parentCode: string | null,
    position: number,
    folderId: number | null = null,
  ): Observable<void> {
    return this.http.put<void>(`${this.taskUrl(projectCode, taskCode)}/move`, {
      parentCode,
      position,
      folderId,
    });
  }

  /** Every live folder of the project, flat (tree built from `parentId` / `position`). */
  folders(projectCode: () => string | undefined): HttpResourceRef<TaskFolder[]> {
    return httpResource<TaskFolder[]>(
      () => {
        const code = projectCode();
        return code ? `${this.projectUrl(code)}/task-folders` : undefined;
      },
      { defaultValue: [] },
    );
  }

  createFolder(projectCode: string, name: string, parentId: number | null): Observable<TaskFolder> {
    return this.http.post<TaskFolder>(`${this.projectUrl(projectCode)}/task-folders`, {
      name,
      parentId,
    });
  }

  renameFolder(projectCode: string, id: number, name: string): Observable<TaskFolder> {
    return this.http.put<TaskFolder>(`${this.projectUrl(projectCode)}/task-folders/${id}`, {
      name,
    });
  }

  /** Moves a folder into `parentId` (`null` = top level) at `position` among its new siblings. */
  moveFolder(
    projectCode: string,
    id: number,
    parentId: number | null,
    position: number,
  ): Observable<void> {
    return this.http.put<void>(`${this.projectUrl(projectCode)}/task-folders/${id}/move`, {
      parentId,
      position,
    });
  }

  /** Deletes the folder and its subfolders; their tasks go back to "no folder". */
  deleteFolder(projectCode: string, id: number): Observable<void> {
    return this.http.delete<void>(`${this.projectUrl(projectCode)}/task-folders/${id}`);
  }

  /** Deletes the task and its whole subtree. */
  delete(projectCode: string, taskCode: string): Observable<void> {
    return this.http.delete<void>(this.taskUrl(projectCode, taskCode));
  }

  timeEntries(
    projectCode: () => string | undefined,
    taskCode: () => string | undefined,
  ): HttpResourceRef<TimeEntry[]> {
    return httpResource<TimeEntry[]>(
      () => {
        const project = projectCode();
        const task = taskCode();
        return project && task ? `${this.taskUrl(project, task)}/time-entries` : undefined;
      },
      { defaultValue: [] },
    );
  }

  bookTime(
    projectCode: string,
    taskCode: string,
    request: TimeEntryRequest,
  ): Observable<TimeBookingResult> {
    return this.http.post<TimeBookingResult>(
      `${this.taskUrl(projectCode, taskCode)}/time-entries`,
      request,
    );
  }

  updateTimeEntry(
    projectCode: string,
    taskCode: string,
    id: number,
    request: TimeEntryRequest,
  ): Observable<TimeBookingResult> {
    return this.http.put<TimeBookingResult>(
      `${this.taskUrl(projectCode, taskCode)}/time-entries/${id}`,
      request,
    );
  }

  deleteTimeEntry(projectCode: string, taskCode: string, id: number): Observable<TaskProgress> {
    return this.http.delete<TaskProgress>(
      `${this.taskUrl(projectCode, taskCode)}/time-entries/${id}`,
    );
  }

  /** Excel export of the project's booked time, `from` → `to` (`yyyy-MM-dd`, both included). */
  exportTime(projectCode: string, from: string, to: string): Observable<Blob> {
    return this.http.get(`${this.projectUrl(projectCode)}/time-entries/export`, {
      params: { from, to },
      responseType: 'blob',
    });
  }

  comments(
    projectCode: () => string | undefined,
    taskCode: () => string | undefined,
  ): HttpResourceRef<TaskComment[]> {
    return httpResource<TaskComment[]>(
      () => {
        const project = projectCode();
        const task = taskCode();
        return project && task ? `${this.taskUrl(project, task)}/comments` : undefined;
      },
      { defaultValue: [] },
    );
  }

  addComment(projectCode: string, taskCode: string, content: string): Observable<TaskComment> {
    return this.http.post<TaskComment>(`${this.taskUrl(projectCode, taskCode)}/comments`, {
      content,
    });
  }

  updateComment(
    projectCode: string,
    taskCode: string,
    id: number,
    content: string,
  ): Observable<TaskComment> {
    return this.http.put<TaskComment>(`${this.taskUrl(projectCode, taskCode)}/comments/${id}`, {
      content,
    });
  }

  deleteComment(projectCode: string, taskCode: string, id: number): Observable<void> {
    return this.http.delete<void>(`${this.taskUrl(projectCode, taskCode)}/comments/${id}`);
  }

  activities(
    projectCode: () => string | undefined,
    taskCode: () => string | undefined,
  ): HttpResourceRef<TaskActivity[]> {
    return httpResource<TaskActivity[]>(
      () => {
        const project = projectCode();
        const task = taskCode();
        return project && task ? `${this.taskUrl(project, task)}/activities` : undefined;
      },
      { defaultValue: [] },
    );
  }

  files(
    projectCode: () => string | undefined,
    taskCode: () => string | undefined,
  ): HttpResourceRef<TaskFile[]> {
    return httpResource<TaskFile[]>(
      () => {
        const project = projectCode();
        const task = taskCode();
        return project && task ? `${this.taskUrl(project, task)}/files` : undefined;
      },
      { defaultValue: [] },
    );
  }

  uploadFiles(
    projectCode: string,
    taskCode: string,
    files: readonly File[],
  ): Observable<TaskFile[]> {
    const body = new FormData();
    for (const file of files) {
      body.append('files', file, file.name);
    }
    return this.http.post<TaskFile[]>(`${this.taskUrl(projectCode, taskCode)}/files`, body);
  }

  /** File content as a Blob (the API requires the Bearer token, so no plain link). */
  downloadFile(projectCode: string, taskCode: string, id: number): Observable<Blob> {
    return this.http.get(`${this.taskUrl(projectCode, taskCode)}/files/${id}`, {
      responseType: 'blob',
    });
  }

  deleteFile(projectCode: string, taskCode: string, id: number): Observable<void> {
    return this.http.delete<void>(`${this.taskUrl(projectCode, taskCode)}/files/${id}`);
  }
}
