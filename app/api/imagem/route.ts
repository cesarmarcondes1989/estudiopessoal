// Imagens: texto (e referências opcionais) → imagem, pelo fal.ai.
// Mesma chamada que o pipeline de vídeo usa para desenhar personagem e storyboard (Nano Banana Pro),
// e o FLUX schnell como opção rápida e barata. As imagens são copiadas para o bucket "midia".
import { db, usuarioAtual } from "@/lib/estudio/supabase";
import { falRun } from "@/lib/estudio/fal";
import { copyToBucket3d } from "@/lib/estudio/storage3d";
import { errorText } from "@/lib/estudio/errors";

export const maxDuration = 120;

const FORMATOS = ["1:1", "9:16", "16:9", "4:3", "3:4"] as const;
const FLUX_TAMANHO: Record<string, string> = { "1:1": "square_hd", "9:16": "portrait_16_9", "16:9": "landscape_16_9", "4:3": "landscape_4_3", "3:4": "portrait_4_3" };
const PRECO = { nano: 0.15, flux: 0.003 }; // US$ por imagem (aprox.)

export async function GET() {
  const uid = await usuarioAtual();
  const { data, error } = await db().from("midia_imagens").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(60);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data);
}

export async function POST(request: Request) {
  const uid = await usuarioAtual();
  const body = (await request.json()) as { prompt?: string; modelo?: string; formato?: string; variacoes?: number; referencias?: string[] };
  const prompt = String(body.prompt ?? "").trim().slice(0, 2000);
  if (!prompt) return Response.json({ error: "Descreva a imagem." }, { status: 400 });
  const modelo = body.modelo === "flux" ? "flux" : "nano";
  const formato = (FORMATOS as readonly string[]).includes(String(body.formato)) ? String(body.formato) : "1:1";
  const n = body.variacoes === 4 ? 4 : 1;
  const referencias = (body.referencias ?? []).filter((u) => typeof u === "string" && u.startsWith("https://")).slice(0, 4);

  const { data: row, error } = await db().from("midia_imagens")
    .insert({ user_id: uid, prompt, modelo, formato, referencias, status: "running" }).select("id").single();
  if (error || !row) return Response.json({ error: error?.message ?? "erro ao criar" }, { status: 500 });

  try {
    let saida: { images: { url: string }[] };
    if (modelo === "flux") {
      saida = await falRun("fal-ai/flux/schnell", { prompt, image_size: FLUX_TAMANHO[formato], num_images: n });
    } else if (referencias.length) {
      saida = await falRun("fal-ai/nano-banana-pro/edit", { prompt, image_urls: referencias, aspect_ratio: formato, resolution: "1K", num_images: n, output_format: "png" });
    } else {
      saida = await falRun("fal-ai/nano-banana-pro", { prompt, aspect_ratio: formato, resolution: "1K", num_images: n, output_format: "png" });
    }
    const urls = await Promise.all(saida.images.map((im, i) => copyToBucket3d(im.url, `imagens/${row.id}-${i + 1}.png`, "image/png")));
    const patch = { status: "done", urls, cost_usd: PRECO[modelo] * urls.length };
    await db().from("midia_imagens").update(patch).eq("id", row.id);
    return Response.json({ id: row.id, ...patch });
  } catch (e) {
    const msg = errorText(e);
    await db().from("midia_imagens").update({ status: "failed", error: msg }).eq("id", row.id);
    return Response.json({ id: row.id, error: msg }, { status: 500 });
  }
}
