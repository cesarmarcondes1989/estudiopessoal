import { db } from "@/lib/estudio/supabase";
import { comoUsuario } from "@/lib/agente/escopo";
import { donoDaChave } from "@/lib/estudio/tokens";
import { r2Configurado } from "@/lib/drive/r2";

export const texto = (msg: string, status = 200) => new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Atalho do iPhone: a chave pessoal (a mesma do sono) vira um cliente preso ao dono. */
export async function autenticar(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { erro: texto("O Estúdio ainda não tem a SUPABASE_SERVICE_ROLE_KEY na Vercel.", 503) };
  if (!r2Configurado()) return { erro: texto("O armazenamento (R2) não está configurado.", 503) };
  const uid = await donoDaChave((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), "saude").catch(() => null);
  if (!uid) return { erro: texto("Chave inválida. Gere outra na tela Saúde e cole no Atalho.", 401) };
  return { uid, sb: comoUsuario(db(), uid) };
}

