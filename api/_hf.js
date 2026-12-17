// Utilitários para falar com um Space do Hugging Face (Gradio) pelo servidor.
export function spaceHost(space) {
  // "tencent/Hunyuan3D-2" -> "https://tencent-hunyuan3d-2.hf.space"
  if (!/^[\w.-]+\/[\w.-]+$/.test(space)) throw new Error("Nome de Space inválido.");
  return "https://" + space.toLowerCase().replace(/[/_.]/g, "-") + ".hf.space";
}
export function authHeaders(token) {
  return token ? { "X-HF-Authorization": "Bearer " + token, Authorization: "Bearer " + token } : {};
}
export function isHfFileUrl(u) {
  try { const x = new URL(u); return x.protocol === "https:" && x.hostname.endsWith(".hf.space"); } catch { return false; }
}
