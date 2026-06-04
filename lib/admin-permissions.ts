export const ADMIN_PERMISSION_VALUES = [
  "DASHBOARD_VIEW",
  "TEAM_MANAGE",
  "PAGES_EDIT",
  "BILLING_VIEW",
  "PRIVACY_VIEW"
] as const;

export type AdminPermissionKey = (typeof ADMIN_PERMISSION_VALUES)[number];

