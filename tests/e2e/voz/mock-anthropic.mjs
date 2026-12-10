// Substituto local da API da Anthropic, SÓ para o teste de voz no navegador.
// Responde no formato da Messages API, com markdown, para conferir que a voz lê sem a marcação.
import http from "node:http";

const port = Number(process.env.MOCK_ANTHROPIC_PORT ?? 3199);
http.createServer((req, res) => {
  if (req.method === "GET") { res.writeHead(200).end("ok"); return; }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const json = JSON.parse(body || "{}");
    const last = [...(json.messages ?? [])].reverse().find((m) => m.role === "user");
    const said = (last?.content ?? []).map((b) => b.text ?? "").join(" ").trim();
    const text = `Entendi: "${said}". Você tem **2 tarefas** atrasadas:\n- Editar o vídeo\n- Enviar a proposta`;
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      model: json.model, stop_reason: "end_turn",
      content: [{ type: "text", text }],
      usage: { input_tokens: 10, output_tokens: 20 },
    }));
  });
}).listen(port, () => console.log(`mock anthropic em ${port}`));
