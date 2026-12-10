import { describe, expect, it } from "vitest";
import { chunkForSpeech, toSpeechText } from "@/lib/speech";

describe("voz do Jarvis — texto para fala", () => {
  it("remove a marcação e mantém o conteúdo", () => {
    const md = "## Resumo do dia\n\nVocê tem **2 tarefas** atrasadas:\n- Editar o vídeo da `Across`\n- Enviar a [proposta](/propostas/1) da Doctor Prime\n\n```\ncódigo\n```";
    expect(toSpeechText(md)).toBe("Resumo do dia. Você tem 2 tarefas atrasadas: Editar o vídeo da Across. Enviar a proposta da Doctor Prime.");
  });

  it("não lê linhas de separador nem estraga valores e palavras com sublinhado", () => {
    expect(toSpeechText("Total: R$ 1.234,56\n---\nCampo cliente_id")).toBe("Total: R$ 1.234,56. Campo cliente_id.");
  });

  it("divide em trechos curtos sem cortar palavras", () => {
    const longa = "Esta é uma frase. ".repeat(30).trim();
    const partes = chunkForSpeech(longa, 60);
    expect(partes.length).toBeGreaterThan(5);
    expect(partes.every((p) => p.length <= 60)).toBe(true);
    expect(partes.join(" ")).toBe(longa);

    const semPontuacao = "palavra ".repeat(50).trim();
    const p2 = chunkForSpeech(semPontuacao, 40);
    expect(p2.every((p) => p.length <= 40 && !p.startsWith(" "))).toBe(true);
    expect(p2.join(" ")).toBe(semPontuacao);
  });

  it("texto vazio não gera fala", () => {
    expect(chunkForSpeech(toSpeechText("   \n---\n"))).toEqual([]);
  });
});

describe("voz do Jarvis — escolha da voz", () => {
  it("prefere voz neural, depois a do Google, e só então as vozes locais (robóticas)", async () => {
    const { rankVoices } = await import("@/lib/speech");
    const lista = [
      { name: "Microsoft Daniel - Portuguese (Brazil)", lang: "pt-BR" },
      { name: "Microsoft Maria - Portuguese (Brazil)", lang: "pt-BR" },
      { name: "Google português do Brasil", lang: "pt-BR" },
      { name: "Google US English", lang: "en-US" },
      { name: "Microsoft Francisca Online (Natural) - Portuguese (Brazil)", lang: "pt-BR" },
      { name: "Microsoft Antonio Online (Natural) - Portuguese (Brazil)", lang: "pt_BR" },
    ];
    expect(rankVoices(lista).map((v) => v.name)).toEqual([
      "Microsoft Antonio Online (Natural) - Portuguese (Brazil)",
      "Microsoft Francisca Online (Natural) - Portuguese (Brazil)",
      "Google português do Brasil",
      "Microsoft Daniel - Portuguese (Brazil)",
      "Microsoft Maria - Portuguese (Brazil)",
    ]);
  });
});
