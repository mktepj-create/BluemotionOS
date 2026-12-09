"use server";
import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/server/web/action";
import { clientIp } from "@/server/web/session";
import { runJarvis } from "@/server/ai/jarvis";
import { rateLimit } from "@/server/web/rate-limit";
import { AppError } from "@/server/errors";

/** Um turno de conversa com o Jarvis. Executa com as permissões de quem pergunta — nunca mais do que isso. */
export async function askJarvisAction(conversationId: string | null, message: string): Promise<ActionState> {
  return runAction(async (actor) => {
    if (!rateLimit(`jarvis:${actor.userId}`, 20, 60_000)) throw new AppError("Muitas mensagens em pouco tempo. Aguarde um minuto.", "rate_limited", 429);
    const r = await runJarvis({ userId: actor.userId!, conversationId, message, ip: await clientIp() });
    revalidatePath("/", "layout");
    return { ok: true, data: { conversationId: r.conversationId, reply: r.reply, steps: r.steps, approvalIds: r.approvalIds } };
  });
}
