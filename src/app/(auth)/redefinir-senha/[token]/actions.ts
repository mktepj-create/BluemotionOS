"use server";
import { getDb } from "@/server/db/client";
import { resetPasswordWithToken } from "@/server/auth/session";
import { errorMessage } from "@/server/errors";

export async function resetAction(_: unknown, fd: FormData) {
  const pw = String(fd.get("password") ?? "");
  if (pw !== String(fd.get("confirm") ?? "")) return { ok: false, message: "As senhas não coincidem." };
  try {
    await getDb().transaction((tx) => resetPasswordWithToken(tx, String(fd.get("token") ?? ""), pw));
    return { ok: true, message: "Senha definida. Entre com o novo acesso." };
  } catch (e) { return { ok: false, message: errorMessage(e) }; }
}
