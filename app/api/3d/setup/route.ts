import { db } from "@/lib/estudio/supabase";
import { runpodRun, runpodStatus } from "@/lib/estudio/runpod";
import { MODEL_FILES } from "@/lib/estudio/three-d";

// Configuração da "minha GPU": status, salvar workflow, baixar modelos, listar modelos.
export async function GET(request: Request) {
  const job = new URL(request.url).searchParams.get("job");
  if (job) {
    try {
      return Response.json(await runpodStatus(job));
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 500 });
    }
  }
  const { data } = await db().from("midia_config").select("value, updated_at").eq("key", "workflow_3d").maybeSingle();
  return Response.json({
    runpodConfigured: Boolean(process.env.RUNPOD_API_KEY && process.env.RUNPOD_3D_ENDPOINT_ID),
    workflowSaved: true, // há um padrão embutido (TRELLIS.2); colar outro é opcional
    workflowCustom: Boolean(data?.value),
    workflowUpdatedAt: data?.updated_at ?? null,
    pricePerHour: Number(process.env.RUNPOD_PRICE_PER_HOUR || 2.72),
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as { action: "workflow" | "download" | "list"; workflow?: string };
  try {
    if (body.action === "workflow") {
      let wf: Record<string, { class_type?: string }>;
      try {
        wf = JSON.parse(body.workflow ?? "");
      } catch {
        return Response.json({ error: "Isso não é um JSON válido." }, { status: 400 });
      }
      const nodes = Object.values(wf ?? {});
      if (!nodes.length || !nodes.every((n) => n && typeof n === "object" && "class_type" in n)) {
        return Response.json(
          { error: "Esse JSON não está no formato API. No ComfyUI use Workflow → Export (API), não o Save comum." },
          { status: 400 },
        );
      }
      if (!nodes.some((n) => n.class_type === "LoadImage")) return Response.json({ error: "O workflow precisa ter um nó LoadImage." }, { status: 400 });
      await db().from("midia_config").upsert({ key: "workflow_3d", value: wf, updated_at: new Date().toISOString() });
      return Response.json({ ok: true, nodes: nodes.length });
    }
    if (body.action === "download") return Response.json({ job: await runpodRun({ action: "download_models", files: MODEL_FILES }) });
    if (body.action === "list") return Response.json({ job: await runpodRun({ action: "list_models" }) });
    return Response.json({ error: "ação desconhecida" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
