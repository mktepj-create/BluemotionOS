/**
 * Preparação de texto para a voz do Jarvis.
 * As respostas vêm em markdown simples (negrito, listas, títulos, links, código); a voz lê só o conteúdo.
 */
export function toSpeechText(markdown: string): string {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, " ") // blocos de código não são lidos em voz alta
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // [texto](link) → texto
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, "$1$2");

  const lines = cleaned
    .split("\n")
    .map((l) => l.replace(/^\s*#{1,6}\s+/, "").replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/^\s*>\s?/, "").trim())
    .filter((l) => l && !/^[-*_|=\s]+$/.test(l)); // linhas só de separadores/tabela

  // Cada linha vira uma frase, para a voz fazer a pausa certa entre itens de lista.
  return lines.map((l) => (/[.!?:;…]$/.test(l) ? l : `${l}.`)).join(" ").replace(/\s{2,}/g, " ").trim();
}

/**
 * Divide o texto em trechos curtos. Alguns navegadores (Chrome) interrompem falas longas
 * depois de ~15 segundos; trechos de até `max` caracteres evitam o corte.
 */
export function chunkForSpeech(text: string, max = 180): string[] {
  const sentences = text.split(/(?<=[.!?;:…])\s+/).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  const push = () => { if (cur) out.push(cur); cur = ""; };
  for (const s of sentences) {
    if (s.length > max) {
      push();
      let rest = s;
      while (rest.length > max) {
        const cut = Math.max(rest.lastIndexOf(", ", max), rest.lastIndexOf(" ", max));
        const at = cut > max * 0.4 ? cut + 1 : max;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      cur = rest;
      continue;
    }
    if (cur && cur.length + 1 + s.length > max) push();
    cur = cur ? `${cur} ${s}` : s;
  }
  push();
  return out;
}

export type VoiceInfo = { name: string; lang: string };

const NATURAL = /natural|online|neural/i;
const MALE = /antonio|daniel|fabio|donato|julio|nicolau|valerio|humberto|macerio|ricardo/i;

/**
 * Vozes em português do Brasil, da mais natural para a mais robótica:
 * vozes neurais ("Natural"/"Online", ex.: Edge) → voz do Google (Chrome) → vozes locais do sistema.
 * Em empate, a voz masculina vem primeiro (o Jarvis tem voz masculina por padrão).
 */
export function rankVoices<T extends VoiceInfo>(voices: T[]): T[] {
  const score = (v: VoiceInfo) => (NATURAL.test(v.name) ? 3 : /google/i.test(v.name) ? 2 : 1) + (MALE.test(v.name) ? 0.5 : 0);
  return voices
    .filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("pt-br"))
    .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
