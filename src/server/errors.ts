export class AppError extends Error {
  constructor(message: string, public code: string, public status: number, public details?: unknown) { super(message); }
}
export class ValidationError extends AppError { constructor(m: string, d?: unknown) { super(m, "validation_error", 400, d); } }
export class ForbiddenError extends AppError { constructor(m = "Você não tem permissão para esta ação") { super(m, "forbidden", 403); } }
export class NotFoundError extends AppError { constructor(m = "Registro não encontrado") { super(m, "not_found", 404); } }
export class ConflictError extends AppError { constructor(m: string, d?: unknown) { super(m, "conflict", 409, d); } }
export class UnauthenticatedError extends AppError { constructor(m = "Sessão expirada. Entre novamente.") { super(m, "unauthenticated", 401); } }

export function errorMessage(e: unknown): string {
  if (e instanceof AppError) return e.message;
  if (e && typeof e === "object" && "issues" in e) {
    const issues = (e as { issues: { path: (string | number)[]; message: string }[] }).issues;
    return issues.map((i) => (i.path.length ? `${i.path.join(".")}: ` : "") + i.message).join("; ");
  }
  return "Erro inesperado. A falha foi registrada.";
}
