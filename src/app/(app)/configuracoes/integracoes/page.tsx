import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getConnection, msConfigured, MS_CONNECT_SCOPES } from "@/server/integrations/microsoft/oauth";
import { Badge, ButtonLink, Notice, Panel, Table, td, th } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { formatDateTime } from "@/lib/format";
import { disconnectMicrosoftAction } from "../actions";

export const metadata = { title: "Integrações" };

/** Situação real de cada integração. Nada aqui é marcado como "ativo" sem autenticação e teste reais. */
const ROADMAP: { name: string; purpose: string; status: string; tone: "pending" | "neutral" }[] = [
  { name: "Canva (Connect API / MCP)", purpose: "Criar, buscar e exportar designs com a identidade da marca", status: "Fase 3 · depende do plano e de app aprovado no Canva", tone: "neutral" },
  { name: "Adobe (UXP / scripts locais)", purpose: "Pastas, exportações e tarefas repetitivas em Premiere, After Effects, Photoshop", status: "Fase 3 · exige ponte local no computador de edição", tone: "neutral" },
  { name: "Google (Ads, Analytics, Perfil da Empresa)", purpose: "Indicadores de campanhas e do Perfil da Empresa", status: "Fase 3 · exige projeto Google Cloud e consentimento OAuth", tone: "neutral" },
  { name: "Meta (Instagram, Facebook, Ads)", purpose: "Métricas de páginas, contas comerciais e campanhas", status: "Fase 3 · exige app Meta, verificação da empresa e App Review", tone: "neutral" },
  { name: "WhatsApp Business Platform (oficial)", purpose: "Receber e responder mensagens, modelos aprovados, follow-ups", status: "Fase 3 · exige número dedicado, verificação e custos por conversa", tone: "pending" },
  { name: "Sistema financeiro atual", purpose: "Contas a pagar/receber e fluxo de caixa realizados", status: "Aguardando: qual sistema a Bluemotion usa hoje", tone: "pending" },
  { name: "Assinatura digital", purpose: "Envio de contratos e propostas para assinatura", status: "Fase 3 · escolha do fornecedor pendente", tone: "neutral" },
];

export default async function Integrations({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const actor = await requirePage("integrations.connect");
  const sp = await searchParams;
  const configured = msConfigured();
  const conn = configured ? await getConnection(getDb(), actor.userId!) : null;
  return (
    <div className="space-y-6">
      {sp.ok && <Notice tone="done">Conta Microsoft 365 conectada.</Notice>}
      {sp.erro === "nao_configurado" && <Notice tone="pending">A integração Microsoft ainda não foi configurada no servidor.</Notice>}
      {sp.erro === "recusado" && <Notice tone="rec">A conexão foi cancelada ou recusada na tela da Microsoft.</Notice>}

      <Panel title="Microsoft 365 — Outlook, Calendário, OneDrive e SharePoint">
        <p className="max-w-prose text-sm text-ink-2">Cada pessoa conecta a própria conta. O BLUEMOTION OS e o Jarvis agem com as permissões dela — nunca com uma conta administrativa única. Envio de e-mails externos e convites passam pela central de aprovações.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {!configured ? (
            <Badge tone="pending">Pendente de configuração no servidor</Badge>
          ) : conn && conn.status === "active" ? (
            <>
              <Badge tone="done">Conectada{conn.accountEmail && ` · ${conn.accountEmail}`}</Badge>
              <span className="text-[13px] text-ink-3">desde {formatDateTime(conn.createdAt)}</span>
              <ActionButton variant="ghost" action={disconnectMicrosoftAction} confirm="Desconectar sua conta Microsoft 365? O Jarvis deixará de acessar seu e-mail, agenda e arquivos.">Desconectar</ActionButton>
            </>
          ) : (
            <>
              {conn?.status === "error" && <Badge tone="rec">Conexão expirada — conecte novamente</Badge>}
              <ButtonLink href="/api/integrations/microsoft/start" prefetch={false}>Conectar minha conta Microsoft 365</ButtonLink>
            </>
          )}
        </div>
        {!configured && (
          <div className="mt-4 rounded-[var(--radius-control)] bg-canvas p-4 text-sm text-ink-2">
            <p className="font-semibold text-ink">O que falta (administrador global do Microsoft 365):</p>
            <ol className="ml-5 mt-1 list-decimal space-y-0.5">
              <li>Registrar o aplicativo “BLUEMOTION OS” no Microsoft Entra ID (passo a passo em INTEGRATIONS.md).</li>
              <li>Cadastrar o Redirect URI do domínio do sistema.</li>
              <li>Conceder as permissões delegadas listadas abaixo (com consentimento de administrador).</li>
              <li>Informar MS_TENANT_ID, MS_CLIENT_ID e MS_CLIENT_SECRET no servidor.</li>
            </ol>
          </div>
        )}
        <p className="mt-4 text-xs text-ink-3">Permissões delegadas solicitadas: {MS_CONNECT_SCOPES.join(", ")}.</p>
      </Panel>

      <Panel title="Próximas integrações" padded={false}>
        <Table>
          <thead><tr><th className={th}>Integração</th><th className={th}>Para quê</th><th className={th}>Situação</th></tr></thead>
          <tbody>{ROADMAP.map((r) => <tr key={r.name}><td className={td + " font-semibold"}>{r.name}</td><td className={td + " text-ink-2"}>{r.purpose}</td><td className={td}><Badge tone={r.tone}>{r.status}</Badge></td></tr>)}</tbody>
        </Table>
      </Panel>
    </div>
  );
}
