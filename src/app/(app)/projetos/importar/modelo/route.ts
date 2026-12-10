import { requireActor } from "@/server/web/session";
import { can } from "@/server/auth/rbac";

/** Planilha-modelo opcional (CSV com separador ";" e acentos, abre direto no Excel brasileiro). */
export async function GET() {
  const actor = await requireActor();
  if (!can(actor, "projects.import")) return new Response("Sem permissão", { status: 403 });
  const linhas = [
    ["Projeto", "Cliente", "Responsável", "Início", "Prazo", "Status", "Área", "Valor", "Etapas", "Pendências", "Fornecedores", "Observações"],
    ["Vídeo institucional 2027", "Nome do cliente", "Nome de quem cuida", "10/01/2027", "28/02/2027", "Em andamento", "Audiovisual", "R$ 12.000,00", "Roteiro ✓; Gravação; Edição", "Aprovar roteiro", "Locação de drone", "Exemplo — apague esta linha"],
  ];
  const csv = "﻿" + linhas.map((l) => l.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(";")).join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="modelo-importacao-projetos.csv"', "cache-control": "no-store" },
  });
}
