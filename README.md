# Foto em 3D

App web que transforma a foto de uma pessoa de corpo inteiro em um modelo 3D e prepara o arquivo para imprimir em resina na Creality HALOT R6.

- Gera o 3D com a IA gratuita Hunyuan3D (Hugging Face).
- Mostra o boneco dentro da área real da HALOT R6 (130 × 82 × 160 mm) e avisa se cabe.
- Ajusta altura em milímetros, base redonda e orientação.
- Baixa STL (impressão), OBJ (animar no Mixamo) e GLB (com cores).
- Inclui guia de impressão e de animação.

É uma página estática (`index.html`), sem build. Para publicar: importe o repositório na Vercel e clique em Deploy.

Licença do Hunyuan3D: uso não comercial. Para venda, use um modelo com licença comercial.

## Configuração (obrigatória)

A IA gratuita só aceita pedidos com login. Na Vercel, em Settings → Environment Variables, crie:

- `HF_TOKEN` = seu token do Hugging Face (huggingface.co → Settings → Access Tokens, tipo "Read").

Depois faça um novo deploy (Deployments → ⋯ → Redeploy).
