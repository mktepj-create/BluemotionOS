import { expect, test } from "@playwright/test";
import { login } from "../helpers";

/**
 * Simula o microfone (SpeechRecognition) e o alto-falante (speechSynthesis) do navegador:
 * as frases "ditas" vêm de window.__falas; o que o Jarvis "fala" fica em window.__falado.
 */
const FAKE_VOICE = `
  window.__falas = [];
  window.__falado = [];
  window.__escutas = 0;
  class FakeRecognition {
    constructor() { this.lang = ""; this.onresult = null; this.onerror = null; this.onend = null; }
    start() {
      window.__escutas++;
      window.__ultimaLingua = this.lang;
      const frase = window.__falas.shift();
      setTimeout(() => {
        if (frase) {
          this.onresult && this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: frase.slice(0, 8) }], { isFinal: false })] });
          this.onresult && this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: frase }], { isFinal: true })] });
        } else {
          this.onerror && this.onerror({ error: "no-speech" });
        }
        this.onend && this.onend();
      }, 300);
    }
    stop() {} abort() {}
  }
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
  window.__log = [];
  let fila = [];
  const fakeSynth = {
    // a fala "dura" 1,2 s: se o chat fosse remontado ou a fala cancelada no meio, o teste percebe
    speak(u) { window.__log.push("speak"); window.__falado.push(u.text); fila.push(u);
      setTimeout(() => { if (u.__cancelada) return; window.__log.push("end"); u.onend && u.onend(); }, window.__duracaoFala || 1200); },
    cancel() { window.__log.push("cancel"); fila.forEach((u) => (u.__cancelada = true)); fila = []; },
    getVoices() { return window.__vozes || []; },
  };
  Object.defineProperty(window, "speechSynthesis", { value: fakeSynth, configurable: true });
`;

test("conversa por voz: ouve, envia ao Jarvis, responde falando e volta a ouvir até o silêncio", async ({ page }) => {
  const id = Date.now().toString().slice(-6);
  const frase1 = `quais tarefas estão atrasadas ${id}`;
  const frase2 = `e as propostas ${id}`;
  await page.addInitScript(FAKE_VOICE);
  await login(page);
  await page.goto("/jarvis");
  const chat = page.getByRole("log", { name: "Mensagens da conversa" });

  const mic = page.getByRole("button", { name: "Conversar por voz" });
  await expect(mic).toBeVisible();
  await page.evaluate((f) => { (window as any).__falas.push(f); }, frase1);
  await mic.click();

  // A fala vira mensagem do usuário e o Jarvis responde (resposta do substituto local da IA).
  await expect(chat.getByText(frase1, { exact: true })).toBeVisible();
  await expect(chat.getByText(/Você tem 2 tarefas atrasadas/)).toBeVisible();

  // Enquanto fala, a conversa por voz continua ativa (o chat não é remontado pela atualização da página).
  await expect(page.getByText(/Jarvis falando/)).toBeVisible();

  // A resposta foi falada, sem a marcação (**), com pausa entre os itens da lista.
  await expect.poll(() => page.evaluate(() => (window as any).__falado.join(" "))).toContain("Você tem 2 tarefas atrasadas: Editar o vídeo. Enviar a proposta.");
  const falado = await page.evaluate(() => (window as any).__falado.join(" "));
  expect(falado).not.toContain("**");
  expect(await page.evaluate(() => (window as any).__ultimaLingua)).toBe("pt-BR");

  // Depois de falar até o fim (sem corte), voltou a ouvir; como ninguém falou, a conversa por voz se encerra sozinha.
  await expect.poll(() => page.evaluate(() => (window as any).__escutas)).toBe(2);
  const log: string[] = await page.evaluate(() => (window as any).__log);
  const i = log.indexOf("speak");
  expect(log.slice(i, log.indexOf("end", i) + 1)).toEqual(["speak", "end"]);
  await expect(page.getByRole("button", { name: "Conversar por voz" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Conversa por voz ativa")).toHaveCount(0);
  await page.screenshot({ path: "evidence/e2e/voz-01-conversa.png", fullPage: true });

  // Segunda rodada no mesmo chat: continua a mesma conversa.
  await page.evaluate((f) => { (window as any).__falas.push(f); }, frase2);
  await page.getByRole("button", { name: "Conversar por voz" }).click();
  await expect(chat.getByText(`Entendi: "${frase2}".`, { exact: false })).toBeVisible();
  await expect(chat.getByText(frase1, { exact: true })).toBeVisible();

  // "Nova conversa" limpa o chat; abrir a conversa pela lista traz o histórico de volta.
  await page.getByRole("link", { name: "Nova conversa" }).click();
  await expect(page.getByText(/O que precisa\?/)).toBeVisible();
  await expect(chat.getByText(frase1, { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: new RegExp(frase1) }).click();
  await expect(chat.getByText(`Entendi: "${frase2}".`, { exact: false })).toBeVisible();
  await expect(chat.getByText(frase1, { exact: true })).toBeVisible();
});

test("sem reconhecimento de voz no navegador, o microfone não aparece e o aviso orienta", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true });
  });
  await login(page);
  await page.goto("/jarvis");
  await expect(page.getByRole("textbox", { name: "Mensagem para o Jarvis" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Conversar por voz" })).toHaveCount(0);
  await expect(page.getByText(/Para conversar por voz, use Chrome, Edge ou Safari/)).toBeVisible();
});

test("microfone bloqueado: mostra como liberar e não fica preso ouvindo", async ({ page }) => {
  await page.addInitScript(() => {
    class Blocked { onerror: any; onend: any; start() { setTimeout(() => { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }, 100); } stop() {} abort() {} }
    (window as any).SpeechRecognition = Blocked;
    (window as any).webkitSpeechRecognition = Blocked;
  });
  await login(page);
  await page.goto("/jarvis");
  await page.getByRole("button", { name: "Conversar por voz" }).click();
  await expect(page.getByText(/bloqueou o microfone/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Conversar por voz" })).toHaveAttribute("aria-pressed", "false");
});

test("Interromper (botão e tecla Esc): para a fala na hora e volta a ouvir", async ({ page }) => {
  await page.addInitScript(FAKE_VOICE);
  await page.addInitScript(() => { (window as any).__duracaoFala = 20000; }); // fala "longa"
  await login(page);
  await page.goto("/jarvis");
  const id = Date.now().toString().slice(-6);

  await page.evaluate((f) => { (window as any).__falas.push(f); }, `resumo do dia ${id}`);
  await page.getByRole("button", { name: "Conversar por voz" }).click();
  await expect(page.getByText(/Jarvis falando/)).toBeVisible();
  await page.screenshot({ path: "evidence/e2e/voz-02-falando-interromper.png" });
  await page.getByRole("button", { name: "Interromper", exact: true }).click();

  // A fala foi cancelada antes do fim e o Jarvis voltou a ouvir; sem nova fala, a voz se encerra.
  await expect.poll(() => page.evaluate(() => (window as any).__escutas)).toBe(2);
  let log: string[] = await page.evaluate(() => (window as any).__log);
  let i = log.indexOf("speak");
  expect(log[i + 1]).toBe("cancel");
  expect(log).not.toContain("end");
  await expect(page.getByRole("button", { name: "Conversar por voz" })).toHaveAttribute("aria-pressed", "false");

  // Mesmo efeito com a tecla Esc.
  await page.evaluate((f) => { (window as any).__falas.push(f); }, `e amanhã ${id}`);
  await page.getByRole("button", { name: "Conversar por voz" }).click();
  await expect(page.getByText(/Jarvis falando/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => (window as any).__escutas)).toBe(4);
  log = await page.evaluate(() => (window as any).__log);
  i = log.lastIndexOf("speak");
  expect(log[i + 1]).toBe("cancel");
  expect(log).not.toContain("end");
});

test("Voz do Jarvis: escolhe a mais natural por padrão, troca, toca amostra e lembra a escolha", async ({ page }) => {
  await page.addInitScript(FAKE_VOICE);
  await page.addInitScript(() => {
    (window as any).__vozes = [
      { name: "Microsoft Daniel - Portuguese (Brazil)", lang: "pt-BR" },
      { name: "Google português do Brasil", lang: "pt-BR" },
      { name: "Microsoft Antonio Online (Natural) - Portuguese (Brazil)", lang: "pt-BR" },
      { name: "Google US English", lang: "en-US" },
    ];
  });
  await login(page);
  await page.goto("/jarvis");
  const seletor = page.getByLabel("Voz do Jarvis");
  await expect(seletor).toHaveValue("Microsoft Antonio Online (Natural) - Portuguese (Brazil)");
  await expect(seletor.locator("option")).toHaveCount(3); // só vozes em português do Brasil

  await seletor.selectOption("Google português do Brasil");
  await expect.poll(() => page.evaluate(() => (window as any).__falado.join(" "))).toContain("Olá, eu sou o Jarvis.");
  await page.reload();
  await expect(page.getByLabel("Voz do Jarvis")).toHaveValue("Google português do Brasil");
});

