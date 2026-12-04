import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { conectar, sincronizar } from "@/lib/atividades/strava";

export const maxDuration = 120;

// GET ?code&state&scope → o Strava voltou: guarda a conexão e já traz a primeira leva de atividades.
export async function GET(req: Request) {
  const u = new URL(req.url), volta = (q: string) => NextResponse.redirect(new URL(`/atividades?${q}`, u.origin));
  const jar = await cookies();
  const estado = jar.get("strava_estado")?.value;
  jar.delete("strava_estado");
  if (u.searchParams.get("error")) return volta("strava=recusado");
  if (!estado || estado !== u.searchParams.get("state")) return volta("strava=erro");
  if (!(u.searchParams.get("scope") ?? "").includes("activity:read")) return volta("strava=sem_permissao");
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", u.origin));
  try {
    await conectar(supabase, user.id, u.searchParams.get("code") ?? "");
    await sincronizar(supabase, user.id, 15).catch((e) => console.error("strava sync inicial:", e));
    return volta("strava=ok");
  } catch (e) {
    console.error("strava retorno:", e);
    return volta("strava=erro");
  }
}
