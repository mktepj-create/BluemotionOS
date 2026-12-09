import "dotenv/config";
import { eq, sql, count } from "drizzle-orm";
import { getDb, closeDb, type Tx } from "./client";
import { approvalPolicies, automations, departments, pipelineStages, rolePermissions, roles, services, users } from "./schema";
import { ALL_PERMISSIONS, DEFAULT_DEPARTMENTS, DEFAULT_ROLES } from "../auth/permissions";
import { DEFAULT_STAGES } from "../modules/crm";
import { DEFAULT_POLICIES } from "../modules/approvals";
import { AUTOMATION_DEFINITIONS } from "../automations/definitions";
import { createUser } from "../modules/users";
import { randomToken } from "../crypto";

/**
 * Dados de referência do sistema (não são dados de negócio fictícios):
 * perfis, permissões, departamentos, etapas do funil, políticas de aprovação, automações
 * e os pacotes audiovisuais oficiais informados pela Bluemotion (sem preços).
 * Idempotente: pode ser executado várias vezes sem duplicar nem sobrescrever personalizações.
 */
export async function bootstrapReferenceData(tx: Tx) {
  for (const d of DEFAULT_DEPARTMENTS) await tx.insert(departments).values(d).onConflictDoNothing();

  for (const [key, def] of Object.entries(DEFAULT_ROLES)) {
    const [existing] = await tx.select().from(roles).where(eq(roles.key, key));
    if (!existing) {
      const [r] = await tx.insert(roles).values({ key, name: def.name, description: def.description }).returning();
      await tx.insert(rolePermissions).values(def.permissions.map((permission) => ({ roleId: r.id, permission })));
    } else if (key === "admin") {
      // O administrador sempre recebe permissões novas criadas em atualizações do sistema.
      await tx.insert(rolePermissions).values(ALL_PERMISSIONS.map((permission) => ({ roleId: existing.id, permission }))).onConflictDoNothing();
    }
  }

  const [{ n: stageCount }] = await tx.select({ n: count() }).from(pipelineStages);
  if (stageCount === 0) {
    await tx.insert(pipelineStages).values(DEFAULT_STAGES.map((s, i) => ({ key: s.key, name: s.name, kind: s.kind, defaultProbability: s.p, position: i + 1 })));
  }

  for (const p of DEFAULT_POLICIES) await tx.insert(approvalPolicies).values(p).onConflictDoNothing();
  for (const a of AUTOMATION_DEFINITIONS) {
    await tx.insert(automations).values({ key: a.key, name: a.name, description: a.description, category: a.category, scheduleCron: a.scheduleCron, params: a.params, autonomyLevel: a.autonomyLevel }).onConflictDoNothing();
  }

  // Pacotes audiovisuais oficiais (informados pela Bluemotion). Preços não são preenchidos.
  const packages = [
    { code: "AV-BLUE-START", name: "Blue Start", description: "Pacote de produção audiovisual — 4 horas de captação", unit: "pacote" },
    { code: "AV-BLUE-FLOW", name: "Blue Flow", description: "Pacote de produção audiovisual — 8 horas de captação", unit: "pacote" },
    { code: "AV-BLUE-MOTION", name: "Blue Motion", description: "Pacote de produção audiovisual — 2 diárias de 8 horas", unit: "pacote" },
  ];
  for (const p of packages) await tx.insert(services).values({ ...p, businessLine: "audiovisual" }).onConflictDoNothing();
}

async function main() {
  const db = getDb();
  await db.transaction(async (tx) => {
    await bootstrapReferenceData(tx);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(users);
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
    if (n === 0) {
      if (!email) { console.log("ℹ Nenhum usuário ainda. Defina BOOTSTRAP_ADMIN_EMAIL e BOOTSTRAP_ADMIN_NAME no .env e rode de novo."); return; }
      const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || `Bm-${randomToken(9)}9`;
      await createUser(tx, null, { email, name: process.env.BOOTSTRAP_ADMIN_NAME || "Administrador", roleKey: "admin", departmentSlug: "direcao", password });
      console.log(`✔ Administrador criado: ${email}`);
      if (!process.env.BOOTSTRAP_ADMIN_PASSWORD) console.log(`  Senha inicial (mostrada só agora — troque após entrar): ${password}`);
    }
  });
  console.log("✔ Dados de referência conferidos");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(closeDb).catch(async (e) => { console.error("✖ Bootstrap falhou:", e); await closeDb(); process.exit(1); });
}
