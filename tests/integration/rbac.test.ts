import { describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { actorForUser, can } from "@/server/auth/rbac";
import { createCompany, getCompanyProfile } from "@/server/modules/companies";
import { createProposal, getProposal } from "@/server/modules/proposals";
import { createUser, setPermissionOverride } from "@/server/modules/users";
import { getDashboard } from "@/server/modules/dashboard";
import { toolsForActor } from "@/server/ai/tools/registry";
import { ensureToolsRegistered } from "@/server/ai/tools";
import { makeUser, uid } from "../helpers";

describe("permissões", () => {
  it("colaborador não vê CRM, custos, financeiro nem gerencia usuários", async () => {
    const colab = await makeUser("colaborador");
    expect(can(colab, "crm.view")).toBe(false);
    expect(can(colab, "proposals.view_costs")).toBe(false);
    expect(can(colab, "finance.view")).toBe(false);
    expect(can(colab, "users.manage")).toBe(false);
    const db = getDb();
    await expect(createCompany(db, colab, { name: `Empresa ${uid()}` })).rejects.toThrow(/Permissão necessária/);
    await expect(createUser(db, colab, { name: "X", email: `x${uid()}@t.local`, roleKey: "admin" })).rejects.toThrow(/Permissão/);
    const d = await getDashboard(db, colab);
    expect(d.commercial).toBeNull();
    expect(d.financial).toBeNull();
  });

  it("marketing vê a proposta mas não os custos e margens", async () => {
    const db = getDb();
    const com = await makeUser("comercial");
    const mkt = await makeUser("marketing");
    const c = await createCompany(db, com, { name: `Cliente Custos ${uid()}` });
    const p = await createProposal(db, com, { companyId: c.id, title: "Cobertura audiovisual", items: [{ description: "Diária de captação", quantity: 1, unitPriceCents: 500000, unitCostCents: 200000 }] });
    const asCom = await getProposal(db, com, p.id);
    expect(asCom.totals.marginCents).toBe(300000);
    const asMkt = await getProposal(db, mkt, p.id);
    expect(asMkt.totals.totalCents).toBe(500000);
    expect(asMkt.totals.marginCents).toBeNull();
    expect(asMkt.items[0].unitCostCents).toBeNull();
    const profile = await getCompanyProfile(db, mkt, c.id);
    expect(profile.summary.totalContractedCents).toBeNull();
  });

  it("prestador externo não acessa clientes", async () => {
    const ext = await makeUser("externo");
    const db = getDb();
    const com = await makeUser("comercial");
    const c = await createCompany(db, com, { name: `Cliente Ext ${uid()}` });
    await expect(getCompanyProfile(db, ext, c.id)).rejects.toThrow(/Permissão/);
  });

  it("exceções individuais concedem e negam além do perfil", async () => {
    const db = getDb();
    const admin = await makeUser("admin");
    const colab = await makeUser("colaborador");
    await setPermissionOverride(db, admin, colab.userId!, "clients.view", "grant");
    expect(can(await actorForUser(db, colab.userId!), "clients.view")).toBe(true);
    const com = await makeUser("comercial");
    await setPermissionOverride(db, admin, com.userId!, "proposals.view_costs", "deny");
    expect(can(await actorForUser(db, com.userId!), "proposals.view_costs")).toBe(false);
  });

  it("o Jarvis só enxerga ferramentas permitidas ao usuário", async () => {
    ensureToolsRegistered();
    const colab = await makeUser("colaborador");
    const names = toolsForActor(colab).map((t) => t.name);
    expect(names).toContain("criar_tarefa");
    expect(names).not.toContain("criar_proposta");
    expect(names).not.toContain("ficha_cliente");
    const dir = await makeUser("direcao");
    expect(toolsForActor(dir).map((t) => t.name)).toContain("criar_proposta");
  });
});
