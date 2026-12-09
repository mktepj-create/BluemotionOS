import { redirect } from "next/navigation";
import { getCurrentActor } from "@/server/web/session";
import { msConfigured } from "@/server/integrations/microsoft/oauth";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  microsoft: "Não foi possível entrar com a Microsoft. Verifique se sua conta está cadastrada no sistema.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; erro?: string }> }) {
  if (await getCurrentActor()) redirect("/");
  const sp = await searchParams;
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-studio p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-2xl font-semibold tracking-[-0.02em]">bluemotion</span>
          <span className="rounded bg-motion px-1.5 py-px font-display text-xs font-semibold">OS</span>
        </div>
        <div className="max-w-md">
          <p className="font-display text-[38px] font-semibold leading-[1.1] tracking-[-0.02em]">Comercial, produção, eventos e mídia no mesmo lugar.</p>
          <p className="mt-4 text-studio-ink">Clientes, propostas, projetos e a equipe conectados — com o Jarvis acompanhando o que precisa de atenção.</p>
        </div>
        <svg className="absolute -right-24 bottom-24 opacity-40" width="520" height="160" viewBox="0 0 520 160" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <path key={i} d={`M0 ${120 - i * 22} C 130 ${40 - i * 10}, 260 ${150 - i * 18}, 520 ${60 - i * 12}`} stroke={i === 0 ? "#2F5BFF" : "#24346A"} strokeWidth={i === 0 ? 3 : 1.5} fill="none" />)}
        </svg>
        <p className="text-xs text-studio-ink">Acesso restrito à equipe Bluemotion.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold">Entrar</h1>
          <p className="mb-6 mt-1 text-sm text-ink-2">Use o e-mail cadastrado pelo administrador.</p>
          {sp.erro && <p role="alert" className="mb-4 text-sm font-medium text-rec">{ERRORS[sp.erro] ?? "Não foi possível entrar."}</p>}
          <LoginForm next={sp.next} msEnabled={msConfigured()} />
          <p className="mt-6 text-xs text-ink-3">Esqueceu a senha? Peça ao administrador um link de redefinição.</p>
        </div>
      </section>
    </div>
  );
}
