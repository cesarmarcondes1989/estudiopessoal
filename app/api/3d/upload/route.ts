import { signedUpload3d } from "@/lib/estudio/storage3d";

// O navegador pede uma URL assinada e sobe a imagem direto no Supabase Storage.
export async function POST(request: Request) {
  try {
    const { filename } = (await request.json()) as { filename?: string };
    const ext = (filename?.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const path = `entradas/${crypto.randomUUID()}.${ext}`;
    return Response.json(await signedUpload3d(path));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
