import { db, usuarioAtual } from "@/lib/estudio/supabase";
import { errorText } from "@/lib/estudio/errors";
import { falRun, falSubmit } from "@/lib/estudio/fal";
import { runpodRun } from "@/lib/estudio/runpod";
import { signedUpload3d } from "@/lib/estudio/storage3d";
import defaultWorkflow from "@/lib/estudio/workflow-trellis2.json";
import { DEFAULT_OPTIONS_3D, TEXT_TO_IMAGE_COST, type Options3D, type Provider3D } from "@/lib/estudio/three-d";

export async function GET() {
  const uid = await usuarioAtual();
  const { data, error } = await db().from("midia_modelos3d").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(60);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data);
}

export async function POST(request: Request) {
  const uid = await usuarioAtual();
  const body = (await request.json()) as { provider: Provider3D; imageUrl?: string; prompt?: string; options?: Partial<Options3D> };
  const options = { ...DEFAULT_OPTIONS_3D, ...body.options };
  const provider: Provider3D = body.provider === "runpod" ? "runpod" : "fal";
  if (!body.imageUrl && !body.prompt?.trim()) return Response.json({ error: "Envie uma imagem ou escreva um texto." }, { status: 400 });

  const { data: row, error } = await db()
    .from("midia_modelos3d")
    .insert({ user_id: uid, provider, prompt: body.prompt?.trim() || null, image_url: body.imageUrl ?? null, options, status: "queued" })
    .select("id")
    .single();
  if (error || !row) return Response.json({ error: error?.message ?? "erro ao criar" }, { status: 500 });
  const id = row.id as string;

  try {
    let imageUrl = body.imageUrl ?? null;
    let cost = 0;
    if (!imageUrl) {
      // texto → imagem de produto, fundo branco (ideal para virar 3D)
      const img = await falRun<{ images: { url: string }[] }>("fal-ai/flux/schnell", {
        prompt: `${body.prompt}. Single object, centered, entire object visible, plain pure white background, soft studio lighting, 3/4 view, high detail product render, no text`,
        image_size: "square_hd",
        num_images: 1,
      });
      imageUrl = img.images[0].url;
      cost += TEXT_TO_IMAGE_COST;
    }

    let jobId: string;
    if (provider === "fal") {
      jobId = await falSubmit("fal-ai/trellis-2", { image_url: imageUrl, resolution: options.resolution, texture_size: options.textureSize });
    } else {
      // workflow salvo no painel; se não houver, usa o padrão embutido (TRELLIS.2)
      const { data: s } = await db().from("midia_config").select("value").eq("key", "workflow_3d").maybeSingle();
      const workflow = s?.value ?? defaultWorkflow;
      const upload = await signedUpload3d(`modelos/${id}.glb`);
      jobId = await runpodRun({ action: "generate", workflow, image_url: imageUrl, upload_url: upload.signedUrl });
    }
    await db().from("midia_modelos3d").update({ image_url: imageUrl, job_id: jobId, status: "running", cost_usd: cost }).eq("id", id);
    return Response.json({ id });
  } catch (e) {
    const msg = errorText(e);
    console.error("[3d] falha ao enviar", id, msg);
    await db().from("midia_modelos3d").update({ status: "failed", error: msg, finished_at: new Date().toISOString() }).eq("id", id);
    return Response.json({ id, error: msg }, { status: 500 });
  }
}
