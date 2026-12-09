import { hash, verify } from "@node-rs/argon2";

// Parâmetros Argon2id (recomendação OWASP: m=19 MiB, t=2, p=1).
const opts = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const MIN_PASSWORD_LENGTH = 10;

export function validatePasswordStrength(pw: string): string | null {
  if (pw.length < MIN_PASSWORD_LENGTH) return `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres`;
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "A senha deve combinar letras e números";
  return null;
}

export const hashPassword = (pw: string) => hash(pw, opts);
export async function verifyPassword(hashStr: string, pw: string): Promise<boolean> {
  try { return await verify(hashStr, pw); } catch { return false; }
}
