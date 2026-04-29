export type UserNotificationType =
  | "ANALYSIS_CREATED"
  | "ANALYSIS_UPDATED"
  | "REPORT_READY"
  | "RADAR_IMPORTED"
  | "SYSTEM";

export type UserNotificationItem = {
  id: string;
  type: UserNotificationType;
  title: string;
  message: string;
  linkUrl: string | null;
  actionUrl?: string | null;
  metadata?: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
};

export type UserNotificationListResult = {
  items: UserNotificationItem[];
  unreadCount: number;
  total: number;
  page: number;
  pageSize: number;
  hasMore?: boolean;
};
