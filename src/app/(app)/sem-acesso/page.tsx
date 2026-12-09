import { PERMISSIONS } from "@/server/auth/permissions";
import { ButtonLink, EmptyState } from "@/components/ui";
export default async function NoAccess({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const label = p && p in PERMISSIONS ? PERMISSIONS[p as keyof typeof PERMISSIONS] : null;
  return <EmptyState title="Você não tem acesso a esta área" description={label ? `É preciso a permissão “${label}”. Peça ao administrador se precisar dela.` : "Peça acesso ao administrador."} action={<ButtonLink href="/" variant="secondary">Voltar para a visão geral</ButtonLink>} />;
}
