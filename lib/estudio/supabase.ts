import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Cliente do servidor (chave secreta: lê e escreve). Nunca importe isto num componente "use client".
let admin: SupabaseClient | null = null;
export function db(): SupabaseClient {
  if (admin) return admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltam NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY nas variáveis de ambiente.");
  admin = createClient(url, key, { auth: { persistSession: false } });
  return admin;
}

export type EventLevel = "info" | "success" | "warn" | "error";

export async function logEvent(
  runId: string,
  message: string,
  opts: { level?: EventLevel; stage?: string; data?: unknown } = {},
) {
  const { error } = await db()
    .from("midia_eventos")
    .insert({ run_id: runId, message, level: opts.level ?? "info", stage: opts.stage ?? null, data: opts.data ?? null });
  if (error) console.error("logEvent", error.message);
}

export async function updateRun(runId: string, patch: Record<string, unknown>) {
  const { error } = await db().from("midia_videos").update(patch).eq("id", runId);
  if (error) throw new Error(`updateRun: ${error.message}`);
}

/** Usuário logado no Studio (as rotas de API ficam atrás do login pelo proxy). */
export async function usuarioAtual(): Promise<string> {
  const { supabaseServer } = await import("@/lib/supabase/server");
  const { data } = await (await supabaseServer()).auth.getUser();
  if (!data.user) throw new Error("Sessão expirada. Entre de novo.");
  return data.user.id;
}
