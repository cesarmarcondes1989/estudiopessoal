import { db, usuarioAtual } from "@/lib/estudio/supabase";
import { errorText } from "@/lib/estudio/errors";
import { falResult, falStatus } from "@/lib/estudio/fal";
import { runpodStatus } from "@/lib/estudio/runpod";
import { copyToBucket3d, publicUrl3d } from "@/lib/estudio/storage3d";
import { FAL_TRELLIS_PRICE, runpodCost, type Options3D } from "@/lib/estudio/three-d";

// Consulta o provedor e atualiza a linha. A tela chama a cada poucos segundos.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const uid = await usuarioAtual();
  const { data: row, error } = await db().from("midia_modelos3d").select("*").eq("id", id).eq("user_id", uid).single();
  if (error || !row) return Response.json({ error: "não encontrado" }, { status: 404 });
  if (row.status !== "running" || !row.job_id) return Response.json(row);

  const patch: Record<string, unknown> = {};
  try {
    if (row.provider === "fal") {
      const s = await falStatus("fal-ai/trellis-2", row.job_id);
      if (s.done) {
        const out = await falResult<{ model_glb: { url: string } }>("fal-ai/trellis-2", row.job_id);
        patch.glb_url = await copyToBucket3d(out.model_glb.url, `modelos/${id}.glb`, "model/gltf-binary");
        patch.status = "done";
        patch.cost_usd = Number(row.cost_usd) + FAL_TRELLIS_PRICE[(row.options as Options3D).resolution ?? 1024];
        patch.exec_ms = Date.now() - new Date(row.created_at).getTime();
      }
    } else {
      const s = await runpodStatus(row.job_id);
      if (s.status === "COMPLETED" || s.status === "FAILED" || s.status === "TIMED_OUT" || s.status === "CANCELLED") {
        patch.queue_ms = s.delayTime ?? null;
        patch.exec_ms = s.executionTime ?? null;
        patch.cost_usd = Number(row.cost_usd) + runpodCost(s.delayTime ?? 0, s.executionTime ?? 0);
        patch.details = s.output ?? null;
        if (s.status === "COMPLETED" && s.output?.ok) {
          patch.status = "done";
          patch.glb_url = publicUrl3d(`modelos/${id}.glb`);
        } else {
          patch.status = "failed";
          patch.error = s.output?.error ?? s.error ?? s.status;
        }
      }
    }
  } catch (e) {
    patch.status = "failed";
    patch.error = errorText(e);
    console.error("[3d] falha ao consultar", id, patch.error);
  }
  if (Object.keys(patch).length) {
    if (patch.status && patch.status !== "running") patch.finished_at = new Date().toISOString();
    await db().from("midia_modelos3d").update(patch).eq("id", id);
  }
  return Response.json({ ...row, ...patch });
}
