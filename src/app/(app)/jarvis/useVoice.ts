"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { chunkForSpeech, toSpeechText } from "@/lib/speech";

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

/** Vozes masculinas pt-BR primeiro (Edge/Windows), depois as mais naturais de cada navegador. */
const PREFERRED_VOICES = ["Antonio", "Daniel", "Google português do Brasil", "Francisca", "Luciana"];

function pickVoice(): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis?.getVoices?.() ?? [];
  const br = all.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("pt-br"));
  for (const name of PREFERRED_VOICES) {
    const v = br.find((x) => x.name.includes(name));
    if (v) return v;
  }
  return br[0] ?? all.find((v) => v.lang?.toLowerCase().startsWith("pt")) ?? null;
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
  const rec = useRef<RecognitionLike | null>(null);
  const heard = useRef("");
  const speechRun = useRef(0);
  const cb = useRef({ onInterim, onFinal });
  cb.current = { onInterim, onFinal };

  useEffect(() => {
    setSupported({ listen: !!recognitionCtor(), speak: typeof window !== "undefined" && "speechSynthesis" in window });
    window.speechSynthesis?.getVoices?.(); // alguns navegadores só carregam as vozes depois da 1ª chamada
    return () => { rec.current?.abort(); window.speechSynthesis?.cancel(); };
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
    const voice = pickVoice();
    setSpeaking(true);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = "pt-BR";
      if (voice) u.voice = voice;
      u.rate = 1.05;
      u.onerror = () => { if (run === speechRun.current) setSpeaking(false); };
      if (i === parts.length - 1) u.onend = () => { if (run !== speechRun.current) return; setSpeaking(false); onDone?.(); };
      synth.speak(u);
    });
  }, []);

  return { supported, listening, speaking, error, setError, listen, cancelListening, speak, stopSpeaking };
}
