import { UserRef } from './ticket.models';

/** Notification kinds — mirror of the backend `NotificationType` enum. */
export type InboxNotificationType = 'MESSAGE_POSTED' | 'ACCOUNT_REQUESTED' | 'TASK_ASSIGNED' | 'TASK_COMMENTED';

/**
 * In-app notification — mirror of `NotificationDto`. Unread message notifications are
 * coalesced per channel: `count` messages, `actor` / `preview` / `createdAt` of the latest one.
 * `ACCOUNT_REQUESTED` (administrators only): no ticket fields, `actor` = the requester,
 * `preview` = their email. `TASK_ASSIGNED` / `TASK_COMMENTED`: task fields set, `preview` = the task
 * title / an excerpt of the latest comment (coalesced per task).
 */
export interface InboxNotification {
  id: number;
  type: InboxNotificationType;
  ticketNumber: string | null;
  ticketTitle: string | null;
  channelId: number | null;
  /** Other customer(s) of the channel. */
  counterpart: string;
  actor: UserRef;
  /** Plain-text excerpt of the latest message. */
  preview: string;
  isForward: boolean;
  /** Posted in the internal thread of the user's customer (no counterpart). */
  isInternal: boolean;
  /** The latest message is the first of its channel: a ticket newly sent to the user's customer. */
  isNewTicket: boolean;
  count: number;
  createdAt: string;
  readAt: string | null;
  projectCode: string | null;
  taskCode: string | null;
  taskTitle: string | null;
}

/** Where a notification leads (router commands + query params). */
export interface NotificationTarget {
  commands: readonly unknown[];
  queryParams?: Record<string, string | number>;
}

export function notificationTarget(n: InboxNotification): NotificationTarget {
  switch (n.type) {
    case 'ACCOUNT_REQUESTED':
      return { commands: ['/admin/account-requests'] };
    case 'TASK_ASSIGNED':
    case 'TASK_COMMENTED':
      return { commands: ['/projects', n.projectCode, 'tasks', n.taskCode] };
    default:
      return { commands: ['/tickets', n.ticketNumber], queryParams: { channel: n.channelId! } };
  }
}

/** Short reference of the notified item, e.g. `TI000042` or `TA000007`. */
export function notificationSubject(n: InboxNotification): string | null {
  return n.taskCode ?? n.ticketNumber;
}

/** What the actor did, e.g. "replied" (follows the actor's name). */
export function notificationAction(n: InboxNotification): string {
  if (n.type === 'ACCOUNT_REQUESTED') {
    return 'requested an account';
  }
  if (n.type === 'TASK_ASSIGNED') {
    return 'assigned you a task';
  }
  if (n.type === 'TASK_COMMENTED') {
    return 'commented a task';
  }
  if (n.isNewTicket && !n.isForward && !n.isInternal) {
    return 'sent you a new ticket';
  }
  if (n.isInternal) {
    return n.isForward ? 'forwarded a message internally' : 'wrote an internal note';
  }
  return n.isForward ? 'forwarded a message' : 'replied';
}

/** Mirror of `NotificationListDto`. */
export interface InboxList {
  items: InboxNotification[];
  unreadCount: number;
}

/** Mirror of `UnreadSummaryDto`. */
export interface UnreadSummary {
  count: number;
  /** Latest unread notification (`null` when none). */
  latestAt: string | null;
}
