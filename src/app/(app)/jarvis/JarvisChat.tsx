"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowUp, Mic, ShieldCheck, Sparkles, Square, Volume2, Wrench } from "lucide-react";
import { RichText } from "@/components/RichText";
import { cx } from "@/components/ui";
import { askJarvisAction } from "./actions";
import { TOOL_LABELS, describeStep } from "./labels";
import { useVoice } from "./useVoice";

type Step = { agent: string; tool: string; status: string };
type Msg = { role: "user" | "assistant"; text: string; tools?: string[]; steps?: Step[]; approvals?: string[]; error?: boolean };

const SUGGESTIONS = [
  "Como está a operação da Bluemotion hoje?",
  "Me mostre o que está atrasado.",
  "Quais propostas ainda não foram aprovadas ou estão sem retorno?",
  "Quais clientes precisam de atenção?",
  "Organize as tarefas da equipe para esta semana.",
];

export function JarvisChat({ conversationId, initial, available, unavailableReason, initialQuery, userFirstName }: {
  conversationId: string | null; initial: Msg[]; available: boolean; unavailableReason: string | null; initialQuery?: string; userFirstName: string;
}) {
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [conv, setConv] = useState(conversationId);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const sentInitial = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, pending]);

  // Conversa por voz: ouvir → enviar → responder falando → ouvir de novo, até a pessoa ficar em silêncio ou encerrar.
  const [voiceMode, setVoiceModeState] = useState(false);
  const voiceModeRef = useRef(false);
  const setVoiceMode = (on: boolean) => { voiceModeRef.current = on; setVoiceModeState(on); };
  const sendRef = useRef<(m: string) => void>(() => {});
  const voice = useVoice({ onInterim: (t) => setText(t), onFinal: (t) => sendRef.current(t) });
  const listenAgain = () => voice.listen({ onEmpty: () => setVoiceMode(false) });
  const exitVoice = () => { setVoiceMode(false); voice.cancelListening(); voice.stopSpeaking(); };
  /** Para a fala do Jarvis na hora e passa a ouvir (se ninguém falar, a voz se encerra sozinha). */
  const interrupt = () => { voice.stopSpeaking(); if (voiceModeRef.current) listenAgain(); };
  useEffect(() => {
    if (!voice.speaking) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") interrupt(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.speaking]);
  const onMic = () => {
    if (!voiceModeRef.current) { setVoiceMode(true); listenAgain(); return; }
    if (voice.speaking) { voice.stopSpeaking(); listenAgain(); return; } // interrompe o Jarvis e passa a ouvir
    exitVoice();
  };

  const send = (message: string) => {
    const m = message.trim();
    if (!m || pending) return;
    setText("");
    setMsgs((x) => [...x, { role: "user", text: m }]);
    start(async () => {
      const r = await askJarvisAction(conv, m);
      if (!r?.ok) {
        const msg = r?.message ?? "Não foi possível responder agora.";
        setMsgs((x) => [...x, { role: "assistant", text: msg, error: true }]);
        if (voiceModeRef.current) voice.speak(msg, () => setVoiceMode(false));
        return;
      }
      const d = r.data as { conversationId: string; reply: string; steps: Step[]; approvalIds: string[] };
      setMsgs((x) => [...x, { role: "assistant", text: d.reply, steps: d.steps, approvals: d.approvalIds }]);
      if (voiceModeRef.current) voice.speak(d.reply, () => { if (voiceModeRef.current) listenAgain(); });
      // Atualiza a URL sem recarregar a tela (mantém o detalhe das etapas desta sessão).
      if (d.conversationId !== conv) { setConv(d.conversationId); window.history.replaceState(null, "", `/jarvis?c=${d.conversationId}`); }
    });
  };

  sendRef.current = send;

  // Troca de conversa (lista ao lado ou "Nova conversa"): recomeça o chat. Não usa `key` no componente:
  // a atualização da página depois de cada resposta remontaria o chat e cortaria a voz no meio.
  useEffect(() => {
    const urlConv = new URLSearchParams(window.location.search).get("c");
    if ((conversationId ?? null) !== urlConv) return; // atualização atrasada, anterior à troca de endereço: ignora
    if (conversationId === conv) return; // mesma conversa — inclusive a que acabou de ser criada aqui
    exitVoice();
    setConv(conversationId);
    setMsgs(initial);
    setText("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => {
    if (initialQuery && available && !sentInitial.current) { sentInitial.current = true; window.history.replaceState(null, "", conv ? `/jarvis?c=${conv}` : "/jarvis"); send(initialQuery); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, available]);

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
      <div role="log" aria-label="Mensagens da conversa" className="flex-1 space-y-5 pb-6">
        {msgs.length === 0 && (
          <div className="pt-6">
            <p className="flex items-center gap-2 font-display text-[22px] font-semibold"><Sparkles className="text-motion" size={22} />Olá, {userFirstName}. O que precisa?</p>
            <p className="mt-1 max-w-prose text-sm text-ink-2">Eu consulto clientes, funil, propostas, projetos e tarefas com as suas permissões, aciono os agentes especializados e executo o que for autorizado. Ações sensíveis passam pela central de aprovações.</p>
            {available && (
              <div className="mt-5 flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-line-strong bg-panel px-3.5 py-2 text-left text-sm hover:border-motion hover:text-motion">{s}</button>)}
              </div>
            )}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            {m.role === "user" ? (
              <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-studio px-4 py-2.5 text-[14.5px] text-white">{m.text}</p>
            ) : (
              <div className={cx("w-full max-w-[92%] rounded-2xl rounded-bl-md border px-4 py-3", m.error ? "border-rec/30 bg-rec-soft" : "border-line bg-panel")}>
                {(m.steps?.length || m.tools?.length) ? (
                  <details className="mb-2 text-[12.5px] text-ink-3">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 hover:text-ink-2"><Wrench size={12} />{(m.steps?.length ?? m.tools?.length)} etapa(s) executada(s)</summary>
                    <ul className="mt-1.5 space-y-0.5 border-l border-line pl-3">
                      {m.steps ? m.steps.map((s, j) => <li key={j} className={s.status !== "success" ? "text-pending" : ""}>{describeStep(s)}</li>)
                        : m.tools!.map((t, j) => <li key={j}>{TOOL_LABELS[t] ?? t}</li>)}
                    </ul>
                  </details>
                ) : null}
                {m.text ? <RichText text={m.text} /> : <p className="text-sm text-ink-3">(sem texto)</p>}
                {m.approvals && m.approvals.length > 0 && (
                  <Link href="/aprovacoes" className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-pending-soft px-3 py-1 text-[13px] font-semibold text-pending"><ShieldCheck size={14} />{m.approvals.length} ação(ões) aguardando aprovação</Link>
                )}
              </div>
            )}
          </div>
        ))}
        {pending && (
          <div className="w-full max-w-[92%] rounded-2xl rounded-bl-md border border-line bg-panel px-4 py-3">
            <p className="text-sm text-ink-2">Jarvis está trabalhando…</p>
            <div className="motion-line mt-2 rounded bg-canvas" data-active="true" />
          </div>
        )}
        <div ref={end} />
      </div>

      <div className="sticky bottom-0 -mx-4 border-t border-line bg-canvas/95 px-4 pb-4 pt-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        {!available ? (
          <p role="status" className="rounded-[var(--radius-control)] border border-pending/30 bg-pending-soft px-4 py-3 text-sm">
            O Jarvis está desativado: <b>{unavailableReason}</b>. As ferramentas, permissões e agentes já estão prontos e testados; falta apenas a chave do provedor de IA no servidor (ver DEPLOYMENT.md).
          </p>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
            {(voiceMode || voice.error) && (
              <div role="status" aria-live="polite" className="mb-2 flex min-h-7 items-center gap-2 text-[13px]">
                {voice.error ? <span className="text-rec">{voice.error}</span>
                  : voice.listening ? <span className="flex items-center gap-2 font-semibold text-rec"><span className="size-2 animate-pulse rounded-full bg-rec" />Ouvindo… pode falar</span>
                  : pending ? <span className="text-ink-2">Jarvis está pensando…</span>
                  : voice.speaking ? <span className="flex items-center gap-2 font-semibold text-motion"><Volume2 size={14} />Jarvis falando…</span>
                  : <span className="text-ink-2">Conversa por voz ativa</span>}
                {voice.speaking && (
                  <button type="button" onClick={interrupt} title="Para a fala na hora e volta a ouvir (atalho: Esc)"
                    className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-motion px-3 py-1 text-[13px] font-semibold text-white hover:bg-motion-dark">
                    <Square size={12} fill="currentColor" />Interromper
                  </button>
                )}
                {voiceMode && <button type="button" onClick={exitVoice} className={cx("rounded-full border border-line-strong px-2.5 py-0.5 text-[12.5px] hover:border-rec hover:text-rec", !voice.speaking && "ml-auto")}>Encerrar voz</button>}
              </div>
            )}
            <div className="relative">
            <textarea ref={input} value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={8000} aria-label="Mensagem para o Jarvis"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
              placeholder={voice.listening ? "Ouvindo…" : "Pergunte ou peça: “prepare uma proposta para…”, “crie uma tarefa para…”, “quais clientes precisam de atenção?”"}
              className="w-full resize-none rounded-2xl border border-line-strong bg-panel py-3 pl-4 pr-24 text-[14.5px] placeholder:text-ink-3 focus:border-motion focus:outline-none focus:ring-2 focus:ring-motion/20" />
            <button type="submit" disabled={pending || !text.trim()} aria-label="Enviar" className="absolute bottom-3.5 right-3 rounded-full bg-motion p-2 text-white hover:bg-motion-dark disabled:bg-line-strong"><ArrowUp size={18} /></button>
            {voice.supported.listen && (
              <button type="button" onClick={onMic} aria-pressed={voiceMode}
                aria-label={!voiceMode ? "Conversar por voz" : voice.speaking ? "Interromper e falar" : "Encerrar conversa por voz"}
                title={!voiceMode ? "Conversar por voz (a fala é transcrita pelo serviço de voz do navegador)" : voice.speaking ? "Interromper e falar" : "Encerrar conversa por voz"}
                className={cx("absolute bottom-3.5 right-12 rounded-full p-2", voiceMode && !voice.speaking ? "bg-rec text-white hover:bg-rec/90" : "text-ink-2 hover:bg-canvas hover:text-motion")}>
                {voiceMode && !voice.speaking ? <Square size={18} /> : <Mic size={18} />}
              </button>
            )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-3">
              <p>Enter envia · Shift+Enter quebra linha · {voice.supported.listen ? "Microfone: conversa por voz" : "Para conversar por voz, use Chrome, Edge ou Safari"} · O Jarvis usa só dados do sistema e indica a origem. Confira números antes de decisões importantes.</p>
              {voice.supported.listen && voice.voices.length > 0 && (
                <label className="flex items-center gap-1.5">Voz do Jarvis:
                  <select value={voice.currentVoice ?? ""} onChange={(e) => voice.chooseVoice(e.target.value)}
                    className="max-w-[16rem] rounded-[var(--radius-control)] border border-line bg-panel px-1.5 py-0.5 text-[12px] text-ink-2 focus:border-motion focus:outline-none">
                    {voice.voices.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
                  </select>
                </label>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
