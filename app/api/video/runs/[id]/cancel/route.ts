import { db, logEvent, usuarioAtual } from "@/lib/estudio/supabase";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const uid = await usuarioAtual();
  await db().from("midia_videos").update({ status: "cancel_requested" }).eq("id", id).eq("user_id", uid).in("status", ["queued", "running"]);
  await logEvent(id, "Pedido de cancelamento recebido — paro na próxima etapa.", { level: "warn" });
  return Response.json({ ok: true });
}
