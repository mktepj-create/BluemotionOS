import type { Permission } from "@/server/auth/permissions";

export const SETTINGS_SECTIONS: { href: string; label: string; perm: Permission }[] = [
  { href: "/configuracoes/integracoes", label: "Integrações", perm: "integrations.connect" },
  { href: "/configuracoes/usuarios", label: "Usuários", perm: "users.manage" },
  { href: "/configuracoes/perfis", label: "Perfis e permissões", perm: "users.manage" },
  { href: "/configuracoes/sistema", label: "Sistema e IA", perm: "settings.manage" },
  { href: "/configuracoes/custos-ia", label: "Custos de IA", perm: "jarvis.view_costs" },
  { href: "/configuracoes/memoria", label: "Memória do Jarvis", perm: "jarvis.use" },
  { href: "/configuracoes/auditoria", label: "Auditoria", perm: "audit.view" },
];
