import { after } from "next/server";
import Head from "@/components/Head";
import AtalhoFotos from "@/components/drive/AtalhoFotos";
import DriveTela, { type ArquivoTela, type PastaTela } from "@/components/drive/DriveTela";
import { supabaseServer } from "@/lib/supabase/server";
import { linkAssinado, r2Configurado } from "@/lib/drive/r2";
import { entenderBusca } from "@/lib/drive/ia";
import { hojeSP, semAcento, tamanhoBR } from "@/lib/drive/comum";

export const maxDuration = 60; // o preenchimento dos lugares roda em lotes de ~25 s

const CAMPOS_BASE = "id,nome,mime,tamanho,chave_mini,largura,altura,tirada_em,status_ia,descricao,tags,pessoas,doc_tipo,vencimento,favorito,lixeira_em,pasta_id,criado_em,lat,lng";
type Ver = "tudo" | "fotos" | "documentos" | "favoritos" | "vencimentos" | "lixeira" | "mapa";

export default async function Drive({ searchParams }: { searchParams: Promise<{ p?: string; q?: string; ver?: string }> }) {
  const sp = await searchParams;
  const ver = (["fotos", "documentos", "favoritos", "vencimentos", "lixeira", "mapa"].includes(sp.ver ?? "") ? sp.ver : "tudo") as Ver;
  const q = (sp.q ?? "").trim().slice(0, 200);
  const pastaId = !q && ver === "tudo" ? sp.p ?? null : null;
  const supabase = await supabaseServer();

  // a coluna "lugar" chega com a migração 0016; até lá a tela funciona sem ela
  const temLugar = !(await supabase.from("drive_arquivos").select("lugar").limit(1)).error;
  const CAMPOS = temLugar ? CAMPOS_BASE + ",lugar" : CAMPOS_BASE;

  const { data: todasPastas } = await supabase.from("drive_pastas").select("id,nome,pai_id,ia_ativa").order("nome");
  const pastas = (todasPastas ?? []) as PastaTela[];

  let query = supabase.from("drive_arquivos").select(CAMPOS).eq("status", "pronto");
  let entendido: string | null = null;
  if (ver === "lixeira") query = query.not("lixeira_em", "is", null);
  else query = query.is("lixeira_em", null);

  if (q) {
    const c = await entenderBusca(q, hojeSP());
    const termos = semAcento(c.termos).trim();
    if (termos) query = query.textSearch("busca", termos, { config: "portuguese", type: "websearch" });
    if (c.de || c.ate) {
      // data da foto quando existe; senão, a data de envio (um único "or" para o PostgREST)
      const f = (col: string) => [c.de && `${col}.gte.${c.de}`, c.ate && `${col}.lte.${c.ate}T23:59:59`].filter(Boolean).join(",");
      query = query.or(`and(${f("tirada_em")}),and(tirada_em.is.null,${f("criado_em")})`);
    }
    if (c.tipo === "foto") query = query.like("mime", "image/%");
    if (c.tipo === "video") query = query.like("mime", "video/%");
    if (c.tipo === "documento") query = query.not("mime", "like", "image/%").not("mime", "like", "video/%");
    const partes = [termos && `“${c.termos}”`, c.tipo && `${c.tipo}s`, c.de && `desde ${c.de.split("-").reverse().join("/")}`, c.ate && `até ${c.ate.split("-").reverse().join("/")}`].filter(Boolean);
    entendido = partes.length ? `Procurando ${partes.join(", ")}` : null;
  } else if (ver === "fotos") query = query.or("mime.like.image/*,mime.like.video/*");
  else if (ver === "documentos") query = query.not("mime", "like", "image/%").not("mime", "like", "video/%");
  else if (ver === "favoritos") query = query.eq("favorito", true);
  else if (ver === "vencimentos") query = query.not("vencimento", "is", null);
  else if (ver === "tudo") query = pastaId ? query.eq("pasta_id", pastaId) : query.is("pasta_id", null);

  query = ver === "vencimentos" ? query.order("vencimento", { ascending: true }) : query.order("tirada_em", { ascending: false, nullsFirst: false }).order("criado_em", { ascending: false });
  let { data: lista } = ver === "mapa" && !q ? { data: [] as Record<string, unknown>[] } : await query.limit(300);

  // nada com todas as palavras? tenta com qualquer uma
  if (q && !(lista ?? []).length) {
    const palavras = semAcento(q).split(/\s+/).filter((w) => w.length > 2);
    if (palavras.length > 1) {
      const r = await supabase.from("drive_arquivos").select(CAMPOS).eq("status", "pronto").is("lixeira_em", null)
        .textSearch("busca", palavras.join(" or "), { config: "portuguese", type: "websearch" }).limit(100);
      lista = r.data;
      if (lista?.length) entendido = `Nada com tudo isso junto; mostrando o que tem alguma das palavras`;
    }
  }

  const configurado = r2Configurado();
  type Linha = Omit<ArquivoTela, "mini"> & { chave_mini: string | null };
  const arquivos: ArquivoTela[] = await Promise.all(((lista ?? []) as unknown as Linha[]).map(async ({ chave_mini, ...a }) => ({
    ...a,
    mini: configurado && chave_mini ? await linkAssinado(chave_mini, "GET", 3600, { tipo: "image/jpeg" }) : null,
  })));
  // mapa: todos os pontos (só id, posição e data; as miniaturas vêm sob demanda)
  let mapa: { pontos: [string, number, number, string | null][]; semLugar: number; temLugar: boolean } | null = null;
  if (ver === "mapa") {
    const pts: [string, number, number, string | null][] = [];
    for (let de = 0; de < 30000; de += 1000) {
      const { data } = await supabase.from("drive_arquivos").select("id,lat,lng,tirada_em").eq("status", "pronto").is("lixeira_em", null).not("lat", "is", null).order("id").range(de, de + 999);
      (data ?? []).forEach((a) => pts.push([a.id, a.lat, a.lng, a.tirada_em ?? null]));
      if ((data ?? []).length < 1000) break;
    }
    const semLugar = temLugar ? (await supabase.from("drive_arquivos").select("id", { count: "exact", head: true }).not("lat", "is", null).is("lugar", null).is("lixeira_em", null)).count ?? 0 : 0;
    mapa = { pontos: pts, semLugar, temLugar };
  }
  // fotos do iPhone que terminaram de subir: termina o processamento (miniatura, data, GPS, IA)
  const { count: doIphone } = await supabase.from("drive_arquivos").select("id", { count: "exact", head: true }).eq("status", "enviando").like("chave", "%/iphone/%");
  // limpa cópias da mesma foto do iPhone (envios repetidos antes da correção) e termina as pendentes
  const { data: nomesIphone } = await supabase.from("drive_arquivos").select("nome").like("chave", "%/iphone/%").limit(5000);
  const temDuplicada = new Set((nomesIphone ?? []).map((x) => x.nome)).size < (nomesIphone ?? []).length;
  if ((doIphone || temDuplicada) && configurado) after(async () => {
    const { finalizarIphone, limparDuplicadas } = await import("@/lib/drive/iphone");
    if (temDuplicada) await limparDuplicadas(supabase).catch((e) => console.error("duplicadas:", e));
    if (doIphone) await finalizarIphone(supabase, 50_000).catch((e) => console.error("iphone:", e));
  });
  const { data: uso } = await supabase.from("drive_uso").select("arquivos,bytes").maybeSingle();

  return (
    <>
      <Head titulo="Drive" sub={`Fotos e documentos num lugar só, com busca por IA. ${uso ? `${uso.arquivos} arquivos · ${tamanhoBR(Number(uso.bytes))}` : ""}`} />
      {!configurado && (
        <div className="card mb-3.5" style={{ borderColor: "var(--color-red)" }}>
          Falta configurar o armazenamento: crie o bucket no Cloudflare R2 e coloque <b>R2_ACCOUNT_ID</b>, <b>R2_ACCESS_KEY_ID</b>, <b>R2_SECRET_ACCESS_KEY</b> e <b>R2_BUCKET</b> na Vercel.
        </div>
      )}
      {ver === "tudo" && !q && !pastaId && <AtalhoFotos />}
      <DriveTela key={`${pastaId}|${ver}|${q}`} pastas={pastas} pastaAtual={pastaId} arquivos={arquivos} ver={ver} q={q} entendido={entendido} podeSubir={configurado} mapa={mapa} />
    </>
  );
}
