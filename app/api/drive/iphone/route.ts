import { after } from "next/server";
import { autenticar, texto } from "@/lib/drive/iphone-auth";
import { desde, finalizarIphone, reservar } from "@/lib/drive/iphone";

// Atalho do iPhone → Drive. Mesma chave pessoal do Atalho do sono ("Authorization: Bearer ep_…").
//   GET  → a partir de quando procurar fotos novas (texto, data ISO)
//   POST {nome, data} → link para o iPhone subir o original direto ao R2 (texto)
export const maxDuration = 120;

export async function GET(req: Request) {
  const a = await autenticar(req);
  if ("erro" in a) return a.erro;
  return texto(await desde(a.sb));
}

export async function POST(req: Request) {
  const a = await autenticar(req);
  if ("erro" in a) return a.erro;
  const tipo = req.headers.get("content-type") ?? "";
  const corpo: Record<string, unknown> = tipo.includes("json") ? await req.json().catch(() => ({})) : tipo.includes("form") ? Object.fromEntries((await req.formData()).entries()) : {};
  const nome = typeof corpo.nome === "string" ? corpo.nome : "";
  if (!nome) return texto("Faltou o nome da foto (campo nome).", 400);
  try {
    const url = await reservar(a.sb, a.uid, { nome, data: typeof corpo.data === "string" ? corpo.data : null });
    after(() => finalizarIphone(a.sb, 60_000).catch((e) => console.error("finalizar:", e))); // termina as anteriores
    return texto(url);
  } catch (e) {
    return texto(`Não consegui reservar: ${(e as Error).message}`, 500);
  }
}
