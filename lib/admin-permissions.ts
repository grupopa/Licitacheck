export const ADMIN_PERMISSION_VALUES = [
  "DASHBOARD_VIEW",
  "TEAM_MANAGE",
  "PAGES_EDIT",
  "BILLING_VIEW",
  "PRIVACY_VIEW"
] as const;

export type AdminPermissionKey = (typeof ADMIN_PERMISSION_VALUES)[number];

export const ADMIN_PERMISSION_LABELS: Record<AdminPermissionKey, string> = {
  DASHBOARD_VIEW: "Dashboard administrativo",
  TEAM_MANAGE: "Gestão da equipe admin",
  PAGES_EDIT: "Edição HTML de páginas",
  BILLING_VIEW: "Financeiro e transações",
  PRIVACY_VIEW: "Privacidade e LGPD"
};

export const ADMIN_PERMISSION_DESCRIPTIONS: Record<AdminPermissionKey, string> = {
  DASHBOARD_VIEW: "Permite acessar visão geral, planos e indicadores administrativos.",
  TEAM_MANAGE: "Permite criar usuários administrativos e definir permissões da equipe.",
  PAGES_EDIT: "Permite editar e publicar HTML das páginas públicas.",
  BILLING_VIEW: "Permite visualizar dados financeiros e transações.",
  PRIVACY_VIEW: "Permite acessar e operar o módulo de governança LGPD."
};
