"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { chunkForSpeech, rankVoices, toSpeechText, type VoiceInfo } from "@/lib/speech";

/**
 * Voz do Jarvis no navegador, sem custo extra:
 *  - ouvir: Web Speech API (SpeechRecognition), em português do Brasil. Só escuta depois de um clique
 *    e para sozinha quando a pessoa fica em silêncio — não existe escuta permanente.
 *  - falar: speechSynthesis, com uma voz pt-BR do próprio sistema/navegador.
 * A transcrição é feita pelo serviço de voz do navegador (no Chrome, pelo Google; no Edge, pela Microsoft;
 * no Safari, pela Apple). O texto transcrito passa pelo Jarvis com as mesmas permissões do chat por texto.
 */

type RecognitionLike = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

function recognitionCtor(): (new () => RecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const VOICE_KEY = "bm.jarvis.voz";

/** A voz escolhida pela pessoa (se ainda existir neste navegador) ou a mais natural disponível. */
function pickVoice(preferred: string | null): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis?.getVoices?.() ?? [];
  return (preferred && all.find((v) => v.name === preferred)) || rankVoices(all)[0] || all.find((v) => v.lang?.toLowerCase().startsWith("pt")) || null;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "O navegador bloqueou o microfone. Clique no cadeado ao lado do endereço do site e permita o microfone.",
  "service-not-allowed": "O navegador bloqueou o reconhecimento de voz neste site.",
  "audio-capture": "Nenhum microfone encontrado neste aparelho.",
  network: "O reconhecimento de voz precisa de internet. Verifique a conexão.",
};

export function useVoice({ onInterim, onFinal }: { onInterim: (text: string) => void; onFinal: (text: string) => void }) {
  const [supported, setSupported] = useState({ listen: false, speak: false });
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [voiceName, setVoiceName] = useState<string | null>(null);
  const voiceNameRef = useRef<string | null>(null);
  const rec = useRef<RecognitionLike | null>(null);
  const heard = useRef("");
  const speechRun = useRef(0);
  const cb = useRef({ onInterim, onFinal });
  cb.current = { onInterim, onFinal };

  useEffect(() => {
    setSupported({ listen: !!recognitionCtor(), speak: typeof window !== "undefined" && "speechSynthesis" in window });
    const synth = window.speechSynthesis;
    // As vozes carregam de forma assíncrona em alguns navegadores (evento voiceschanged).
    const load = () => setVoices(rankVoices(synth?.getVoices?.() ?? []).map((v) => ({ name: v.name, lang: v.lang })));
    load();
    synth?.addEventListener?.("voiceschanged", load);
    try { const saved = localStorage.getItem(VOICE_KEY); voiceNameRef.current = saved; setVoiceName(saved); } catch { /* armazenamento indisponível */ }
    return () => { synth?.removeEventListener?.("voiceschanged", load); rec.current?.abort(); synth?.cancel(); };
  }, []);

  const stopSpeaking = useCallback(() => {
    speechRun.current++;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  /** Escuta uma fala. Ao terminar: entrega o texto (onFinal) ou chama onEmpty se não ouviu nada. */
  const listen = useCallback((opts?: { onEmpty?: () => void }) => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    stopSpeaking();
    rec.current?.abort();
    setError(null);
    heard.current = "";
    const r = new Ctor();
    r.lang = "pt-BR";
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) heard.current += `${res[0].transcript} `;
        else interim += res[0].transcript;
      }
      cb.current.onInterim(`${heard.current}${interim}`.trim());
    };
    r.onerror = (e) => {
      const code = e?.error ?? "";
      if (code === "no-speech" || code === "aborted") return;
      setError(ERRORS[code] ?? "Não consegui ouvir. Tente de novo.");
    };
    r.onend = () => {
      if (rec.current !== r) return; // substituída por outra escuta
      rec.current = null;
      setListening(false);
      const text = heard.current.trim();
      if (text) cb.current.onFinal(text);
      else opts?.onEmpty?.();
    };
    rec.current = r;
    setListening(true);
    try { r.start(); } catch { rec.current = null; setListening(false); setError("Não foi possível iniciar o microfone."); }
  }, [stopSpeaking]);

  /** Cancela a escuta sem enviar nada. */
  const cancelListening = useCallback(() => {
    const r = rec.current;
    rec.current = null;
    r?.abort();
    setListening(false);
  }, []);

  /** Lê a resposta em voz alta; onDone é chamado só se a leitura terminar sem ser interrompida. */
  const speak = useCallback((markdown: string, onDone?: () => void) => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const parts = chunkForSpeech(toSpeechText(markdown));
    if (!synth || parts.length === 0) { onDone?.(); return; }
    synth.cancel();
    const run = ++speechRun.current;
    const voice = pickVoice(voiceNameRef.current);
    setSpeaking(true);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = "pt-BR";
      if (voice) { try { u.voice = voice; } catch { /* voz indisponível: usa a padrão do idioma */ } }
      u.rate = 1.05;
      u.onerror = () => { if (run === speechRun.current) setSpeaking(false); };
      if (i === parts.length - 1) u.onend = () => { if (run !== speechRun.current) return; setSpeaking(false); onDone?.(); };
      synth.speak(u);
    });
  }, []);

  /** Troca a voz do Jarvis (fica salva neste navegador) e toca uma amostra. */
  const chooseVoice = useCallback((name: string) => {
    voiceNameRef.current = name;
    setVoiceName(name);
    try { localStorage.setItem(VOICE_KEY, name); } catch { /* armazenamento indisponível */ }
    speak("Olá, eu sou o Jarvis.");
  }, [speak]);

  const currentVoice = voiceName && voices.some((v) => v.name === voiceName) ? voiceName : voices[0]?.name ?? null;

  return { supported, listening, speaking, error, setError, listen, cancelListening, speak, stopSpeaking, voices, currentVoice, chooseVoice };
}
