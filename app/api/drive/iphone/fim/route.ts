import { autenticar } from "@/lib/drive/iphone-auth";
import { finalizarIphone, limparDuplicadas } from "@/lib/drive/iphone";

// Último passo do Atalho: termina o que acabou de subir e responde para a notificação.
export const maxDuration = 300;

export async function POST(req: Request) {
  const a = await autenticar(req);
  if ("erro" in a) return a.erro;
  await limparDuplicadas(a.sb).catch((e) => console.error("duplicadas:", e));
  const n = await finalizarIphone(a.sb, 240_000);
  const { count } = await a.sb.from("drive_arquivos").select("id", { count: "exact", head: true }).eq("status", "enviando").like("chave", "%/iphone/%");
  const msg = n ? `📷 ${n} foto${n > 1 ? "s" : ""} nova${n > 1 ? "s" : ""} no Drive.` : "Nenhuma foto nova.";
  return new Response(count ? `${msg} ${count} ainda terminando; ficam prontas sozinhas.` : msg, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
