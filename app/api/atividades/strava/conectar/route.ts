import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { stravaConfigurado, urlAutorizar } from "@/lib/atividades/strava";

// GET → manda para a tela de autorização do Strava (com um código anti-falsificação no cookie).
export async function GET(req: Request) {
  if (!stravaConfigurado()) return NextResponse.json({ erro: "Configure STRAVA_CLIENT_ID e STRAVA_CLIENT_SECRET na Vercel." }, { status: 503 });
  const estado = crypto.randomUUID();
  (await cookies()).set("strava_estado", estado, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return NextResponse.redirect(urlAutorizar(new URL(req.url).origin, estado));
}
