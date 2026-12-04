import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { linkAssinado, apagarObjeto, r2Configurado } from "@/lib/drive/r2";

// GET /api/drive/diagnostico → testa a conexão com o R2 pelo servidor e mostra o erro do R2, se houver.
// Nunca mostra as chaves; só o tamanho delas (o R2 espera 32 e 64 caracteres).
export async function GET() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const env = (k: string) => (process.env[k] ?? "");
  const chaves = {
    R2_ACCOUNT_ID: { caracteres: env("R2_ACCOUNT_ID").length, esperado: 32, espacos: /\s/.test(env("R2_ACCOUNT_ID")) },
    R2_ACCESS_KEY_ID: { caracteres: env("R2_ACCESS_KEY_ID").length, esperado: 32, espacos: /\s/.test(env("R2_ACCESS_KEY_ID")) },
    R2_SECRET_ACCESS_KEY: { caracteres: env("R2_SECRET_ACCESS_KEY").length, esperado: 64, espacos: /\s/.test(env("R2_SECRET_ACCESS_KEY")) },
    R2_BUCKET: env("R2_BUCKET"),
  };
  if (!r2Configurado()) return NextResponse.json({ ok: false, chaves, erro: "variáveis do R2 faltando" });
  const chave = `${user.id}/diagnostico.txt`;
  const passos: Record<string, unknown> = {};
  try {
    const put = await fetch(await linkAssinado(chave, "PUT", 120), { method: "PUT", body: "ok", headers: { "content-type": "text/plain" } });
    passos.enviar = { status: put.status, resposta: put.ok ? "ok" : (await put.text()).slice(0, 400) };
    if (put.ok) {
      const get = await fetch(await linkAssinado(chave, "GET", 120));
      passos.ler = { status: get.status };
      await apagarObjeto(chave);
      passos.apagar = "ok";
    }
  } catch (e) {
    passos.erro = (e as Error).message;
  }
  return NextResponse.json({ ok: (passos.enviar as { status?: number })?.status === 200, chaves, passos });
}
