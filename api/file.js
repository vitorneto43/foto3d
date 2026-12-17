import { authHeaders, isHfFileUrl } from "./_hf.js";

// Repassa o arquivo 3D gerado (evita bloqueio de CORS no navegador).
export default async function handler(req, res) {
  const u = String(req.query.u || "");
  if (!isHfFileUrl(u)) { res.status(400).send("Endereço inválido"); return; }
  const token = String(req.headers["x-hf-token"] || process.env.HF_TOKEN || "");
  const r = await fetch(u, { headers: authHeaders(token) });
  if (!r.ok || !r.body) { res.status(r.status || 502).send("Falha ao baixar o modelo"); return; }
  res.setHeader("Content-Type", r.headers.get("content-type") || "application/octet-stream");
  res.setHeader("Cache-Control", "no-store");
  const reader = r.body.getReader();
  while (true) { const { value, done } = await reader.read(); if (done) break; res.write(Buffer.from(value)); }
  res.end();
}
