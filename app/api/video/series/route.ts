import { db, usuarioAtual } from "@/lib/estudio/supabase";

export async function GET() {
  const uid = await usuarioAtual();
  const { data, error } = await db()
    .from("midia_series")
    .select("id, name, reference_image_url, story_so_far, created_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data);
}
