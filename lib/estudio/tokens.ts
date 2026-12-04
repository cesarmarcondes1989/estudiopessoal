import { db } from "@/lib/estudio/supabase";

// Chaves pessoais (ex.: Atalho do iPhone). Só o hash fica no banco; a chave aparece uma vez na tela.
export async function hashChave(chave: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(chave.trim()));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function novaChave() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return "ep_" + btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Dono da chave (ou null). Usa a chave do servidor: a requisição chega sem login. */
export async function donoDaChave(chave: string, escopo: string): Promise<string | null> {
  if (!/^ep_[\w-]{20,}$/.test(chave.trim())) return null;
  const admin = db();
  const { data } = await admin.from("ep_tokens").select("id,user_id").eq("hash", await hashChave(chave)).eq("escopo", escopo).maybeSingle();
  if (!data) return null;
  await admin.from("ep_tokens").update({ usado_em: new Date().toISOString() }).eq("id", data.id);
  return data.user_id;
}
