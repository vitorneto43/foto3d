import { spaceHost, authHeaders } from "./_hf.js";

// Recebe a foto, manda para o Hunyuan3D e devolve o progresso linha a linha (NDJSON).
export default async function handler(req, res) {
  if (req.method !== "POST") { res.status(405).json({ error: "Use POST" }); return; }
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const send = o => res.write(JSON.stringify(o) + "\n");
  const fail = msg => { send({ type: "error", text: msg }); res.end(); };

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const token = (body.token || process.env.HF_TOKEN || "").trim();
    if (!token) return fail("Falta o token do Hugging Face. Cadastre a variável HF_TOKEN na Vercel ou coloque o token nas configurações avançadas.");
    const space = body.space || "tencent/Hunyuan3D-2";
    const host = spaceHost(space);
    const H = authHeaders(token);
    const best = body.quality === "best";

    const m = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(body.image || "");
    if (!m) return fail("Foto inválida.");
    const img = Buffer.from(m[2], "base64");

    send({ type: "status", text: "Acordando a IA (pode levar 1 minuto na primeira vez)…" });
    const cfgRes = await fetch(host + "/config", { headers: H });
    if (!cfgRes.ok) return fail("A IA não respondeu (config " + cfgRes.status + "). Ela pode estar reiniciando; tente de novo em alguns minutos.");
    const cfg = await cfgRes.json();
    const deps = cfg.dependencies || [];
    const fnName = body.color ? "generation_all" : "shape_generation";
    const idx = deps.findIndex(d => d.api_name === fnName);
    if (idx < 0) return fail(body.color ? "Esta IA não está oferecendo a geração com cores agora. Tente sem cores." : "A IA mudou e não tem mais a função de gerar forma. Avise o desenvolvedor.");
    const dep = deps[idx];
    const fnIndex = dep.id ?? idx;
    // Gradio 5 usa "/gradio_api"; Gradio 4 (caso do Hunyuan3D-2) usa a raiz.
    let prefix = typeof cfg.api_prefix === "string" ? cfg.api_prefix.replace(/\/$/, "") : (String(cfg.version || "").startsWith("4") ? "" : "/gradio_api");

    send({ type: "status", text: body.color ? "Enviando a foto (com cores demora mais)…" : "Enviando a foto…" });
    const fd = new FormData();
    fd.append("files", new Blob([img], { type: m[1] }), "foto." + (m[1].split("/")[1] || "jpg"));
    let upRes = await fetch(host + prefix + "/upload", { method: "POST", headers: H, body: fd });
    if (upRes.status === 404) { // tenta o outro formato de endereço
      prefix = prefix ? "" : "/gradio_api";
      const fd2 = new FormData(); fd2.append("files", new Blob([img], { type: m[1] }), "foto.jpg");
      upRes = await fetch(host + prefix + "/upload", { method: "POST", headers: H, body: fd2 });
    }
    if (!upRes.ok) return fail("Falha ao enviar a foto (" + upRes.status + ").");
    const [path] = await upRes.json();
    const image = { path, meta: { _type: "gradio.FileData" }, orig_name: "foto.jpg" };

    const data = ["", image, null, null, null, null, best ? 50 : 30, 5, 1234, best ? 380 : 256, !!body.rembg, 8000, true];
    // Se a interface tiver um número diferente de entradas, ajusta mantendo a ordem conhecida.
    if (Array.isArray(dep.inputs) && dep.inputs.length && dep.inputs.length !== data.length) {
      return fail("A IA mudou o formato (agora pede " + dep.inputs.length + " informações). Avise o desenvolvedor para atualizar o app.");
    }
    const session = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const joinRes = await fetch(host + prefix + "/queue/join", {
      method: "POST", headers: { ...H, "Content-Type": "application/json" },
      body: JSON.stringify({ data, fn_index: fnIndex, session_hash: session, event_data: null, trigger_id: dep.targets?.[0]?.[0] ?? null })
    });
    if (!joinRes.ok) return fail("A IA recusou o pedido (" + joinRes.status + "): " + (await joinRes.text()).slice(0, 200));

    send({ type: "status", text: "Na fila…" });
    const stream = await fetch(host + prefix + "/queue/data?session_hash=" + session, { headers: { ...H, Accept: "text/event-stream" } });
    if (!stream.ok || !stream.body) return fail("Não consegui acompanhar a fila (" + stream.status + ").");

    const reader = stream.body.getReader(); const dec = new TextDecoder(); let buf = "";
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        let msg; try { msg = JSON.parse(line.slice(5)); } catch { continue; }
        if (msg.msg === "estimation") send({ type: "status", text: msg.rank > 0 ? "Na fila: posição " + (msg.rank + 1) : "Sua vez está chegando…" });
        else if (msg.msg === "process_starts") send({ type: "status", text: body.color ? "Criando o modelo 3D e pintando as cores…" : "Criando o modelo 3D…" });
        else if (msg.msg === "process_completed") {
          if (!msg.success) {
            const t = String(msg.output?.error || "erro desconhecido");
            return fail(/quota|ZeroGPU|exceeded/i.test(t) ? "A cota grátis de GPU acabou por hoje para este token. Tente amanhã ou use outro token." : "A IA deu erro: " + t);
          }
          // A saída pode vir direta, dentro de gr.update ({__type__:"update", value:...}) ou como texto.
          const outs = msg.output?.data || [];
          const all = []; collectFiles(outs, all);
          // Com cores, a IA devolve dois arquivos: o branco e o "textured". Prefere o colorido.
          const f = all.find(x => /textur/i.test(String(x.path || x.url || x.orig_name))) || (body.color ? all[all.length - 1] : all[0]);
          const url = f && (f.url || (f.path ? host + prefix + "/file=" + f.path : null));
          if (!url) return fail("A IA não devolveu o arquivo 3D. Resposta: " + JSON.stringify(outs).slice(0, 300));
          send({ type: "done", url, name: f.orig_name || (String(f.path || url).split("/").pop().split("?")[0]) || "modelo.glb" });
          reader.cancel().catch(() => {}); res.end(); return;
        } else if (msg.msg === "unexpected_error") return fail("Erro inesperado na IA: " + (msg.message || ""));
      }
    }
    fail("A conexão com a IA terminou antes do resultado. Tente de novo.");
  } catch (e) {
    fail("Erro no servidor: " + (e?.message || e));
  }
}

// Junta, de qualquer nível da resposta, todos os arquivos 3D (glb/obj/ply/stl), na ordem.
function collectFiles(x, out, depth = 0) {
  if (!x || depth > 5) return;
  const is3d = v => typeof v === "string" && /\.(glb|gltf|obj|ply|stl)(\?|$)/i.test(v);
  if (typeof x === "string") { if (is3d(x)) out.push({ path: x }); return; }
  if (Array.isArray(x)) { x.forEach(v => collectFiles(v, out, depth + 1)); return; }
  if (typeof x === "object") {
    if (is3d(x.url) || is3d(x.path) || is3d(x.orig_name)) { out.push(x); return; }
    for (const k of ["value", "data", "file"]) collectFiles(x[k], out, depth + 1);
  }
}
