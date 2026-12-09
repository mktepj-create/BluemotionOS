import { getDb } from "@/server/db/client";
import { getCurrentActor } from "@/server/web/session";
import { getProposal } from "@/server/modules/proposals";
import { renderProposalPdf } from "@/server/modules/proposal-pdf";
import { audit } from "@/server/audit";
import { AppError, errorMessage } from "@/server/errors";
import { requireId } from "@/server/modules/companies";

export const dynamic = "force-dynamic";

/** PDF para o cliente. Só existe depois da aprovação interna; custos e margens nunca entram no documento. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentActor();
  if (!actor) return new Response("Sessão expirada", { status: 401 });
  try {
    const id = requireId((await params).id, "proposta");
    const db = getDb();
    const full = await getProposal(db, actor, id);
    if (!["approved", "sent", "accepted"].includes(full.proposal.status)) {
      return new Response("O PDF fica disponível depois da aprovação interna da proposta.", { status: 409, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    const pdf = await renderProposalPdf(full);
    await audit(db, actor, "proposal.pdf", { entityType: "proposal", entityId: id });
    const name = `Proposta-${full.proposal.number}-${full.company.name.normalize("NFD").replace(/[^\w]+/g, "-").replace(/-+/g, "-")}.pdf`;
    return new Response(new Uint8Array(pdf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${name}"`, "cache-control": "private, no-store" } });
  } catch (e) {
    return new Response(errorMessage(e), { status: e instanceof AppError ? e.status : 500, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
}
