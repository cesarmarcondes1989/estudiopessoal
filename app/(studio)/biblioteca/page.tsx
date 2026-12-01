import Link from "next/link";
import Head from "@/components/Head";
import { supabaseServer } from "@/lib/supabase/server";

type Item = { id: string; tipo: "Imagem" | "Vídeo" | "3D"; titulo: string; capa: string | null; url: string; href: string; quando: string };
const TIPOS = ["Tudo", "Imagem", "Vídeo", "3D"] as const;

export default async function Biblioteca({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const { tipo = "Tudo" } = await searchParams;
  const supabase = await supabaseServer();
  const [img, vid, m3d] = await Promise.all([
    supabase.from("midia_imagens").select("id,prompt,urls,created_at").eq("status", "done").order("created_at", { ascending: false }).limit(80),
    supabase.from("midia_videos").select("id,theme,script,thumbnail_url,final_video_url,created_at").eq("status", "done").order("created_at", { ascending: false }).limit(40),
    supabase.from("midia_modelos3d").select("id,prompt,image_url,glb_url,created_at").eq("status", "done").order("created_at", { ascending: false }).limit(40),
  ]);
  const itens: Item[] = [
    ...(img.data ?? []).flatMap((i) => (i.urls as string[]).map((u, k) => ({ id: `${i.id}-${k}`, tipo: "Imagem" as const, titulo: i.prompt, capa: u, url: u, href: "/imagem", quando: i.created_at }))),
    ...(vid.data ?? []).map((v) => ({ id: v.id, tipo: "Vídeo" as const, titulo: (v.script as { title?: string } | null)?.title ?? v.theme ?? "Vídeo", capa: v.thumbnail_url, url: v.final_video_url, href: `/video/${v.id}`, quando: v.created_at })),
    ...(m3d.data ?? []).map((m) => ({ id: m.id, tipo: "3D" as const, titulo: m.prompt ?? "Modelo 3D", capa: m.image_url, url: m.glb_url, href: "/3d", quando: m.created_at })),
  ].filter((i) => tipo === "Tudo" || i.tipo === tipo).sort((a, b) => b.quando.localeCompare(a.quando));

  return (
    <>
      <Head titulo="Biblioteca" sub="Tudo o que você gerou, num só lugar: imagens, vídeos e modelos 3D." />
      <div className="flex gap-1.5 flex-wrap mb-3.5">
        {TIPOS.map((t) => <Link key={t} href={t === "Tudo" ? "/biblioteca" : `/biblioteca?tipo=${encodeURIComponent(t)}`} className={`chip ${tipo === t ? "chip-on" : ""}`}>{t}</Link>)}
      </div>
      <div className="card">
        {!itens.length && <p className="note">Nada aqui ainda. Gere uma imagem, um vídeo ou um modelo 3D.</p>}
        <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]">
          {itens.map((i) => (
            <Link key={i.id} href={i.href} className="group relative rounded-xl overflow-hidden aspect-square bg-bg3 block" title={i.titulo}>
              {i.capa
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={i.capa} alt={i.titulo} className="w-full h-full object-cover" loading="lazy" />
                : <span className="grid place-items-center w-full h-full note p-2 text-center">{i.titulo}</span>}
              <span className="absolute left-1.5 bottom-1.5 tag !bg-bg/80">{i.tipo}</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
