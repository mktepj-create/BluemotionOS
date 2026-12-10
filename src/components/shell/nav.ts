import type { Permission } from "@/server/auth/permissions";

export type NavItem = { href: string; label: string; icon: string; perm: Permission };

export const NAV: NavItem[] = [
  { href: "/", label: "Visão geral", icon: "gauge", perm: "dashboard.view" },
  { href: "/jarvis", label: "Jarvis", icon: "sparkles", perm: "jarvis.use" },
  { href: "/comercial", label: "Comercial", icon: "kanban", perm: "crm.view" },
  { href: "/clientes", label: "Clientes", icon: "building", perm: "clients.view" },
  { href: "/propostas", label: "Propostas", icon: "file", perm: "proposals.view" },
  { href: "/projetos", label: "Projetos", icon: "folder", perm: "projects.view" },
  { href: "/projetos/importar", label: "Importar projetos", icon: "upload", perm: "projects.import" },
  { href: "/historico", label: "Histórico financeiro", icon: "history", perm: "finance.view" },
  { href: "/tarefas", label: "Tarefas", icon: "check", perm: "tasks.view" },
  { href: "/aprovacoes", label: "Aprovações", icon: "shield", perm: "approvals.view" },
  { href: "/automacoes", label: "Automações", icon: "zap", perm: "automations.view" },
  { href: "/configuracoes", label: "Configurações", icon: "settings", perm: "integrations.connect" },
];

/** Módulos previstos no roadmap — exibidos apenas como informação, sem telas falsas. */
export const UPCOMING = ["Marketing e calendário editorial", "Audiovisual e gravações", "Eventos e logística", "Equipamentos e reservas", "Mídia e inventário de painéis", "Financeiro e controladoria", "Compras e fornecedores", "Documentos", "Relatórios"];
