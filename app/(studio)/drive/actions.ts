"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { apagarObjeto, lerInicio, linkAssinado } from "@/lib/drive/r2";
import { analisarArquivo, iaSuporta } from "@/lib/drive/ia";
import { db } from "@/lib/estudio/supabase";
import { clienteParaDepois } from "@/lib/agente/escopo";
import { preencherLugar } from "@/lib/drive/lugar";
import type { ArquivoTela } from "@/components/drive/DriveTela";

const pronto = () => revalidatePath("/drive", "layout");
const uuid = z.string().uuid();
const nomeOk = z.string().trim().min(1).max(250);

export async function criarPasta(nome: string, pai: string | null) {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("drive_pastas").insert({ nome: nomeOk.parse(nome), pai_id: pai ? uuid.parse(pai) : null }).select("id").single();
  if (error) throw new Error(error.message);
  pronto();
  return data.id as string;
}

// Para subir uma pasta inteira: cria (ou reaproveita) cada subpasta do caminho e devolve caminho → id.
export async function garantirPastas(caminhos: string[], raiz: string | null) {
  const supabase = await supabaseServer();
  const mapa: Record<string, string | null> = { "": raiz };
  const unicos = [...new Set(caminhos.filter(Boolean))].sort((a, b) => a.split("/").length - b.split("/").length);
  for (const cam of unicos.slice(0, 500)) {
    const partes = cam.split("/"), nome = partes.pop()!, pai = mapa[partes.join("/")] ?? raiz;
    let q = supabase.from("drive_pastas").select("id").eq("nome", nome).limit(1);
    q = pai ? q.eq("pai_id", pai) : q.is("pai_id", null);
    const { data: achou } = await q.maybeSingle();
    if (achou) { mapa[cam] = achou.id; continue; }
    const { data, error } = await supabase.from("drive_pastas").insert({ nome: nomeOk.parse(nome), pai_id: pai }).select("id").single();
    if (error) throw new Error(error.message);
    mapa[cam] = data.id;
  }
  pronto();
  return mapa;
}

export async function renomearPasta(id: string, nome: string) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("drive_pastas").update({ nome: nomeOk.parse(nome) }).eq("id", uuid.parse(id));
  if (error) throw new Error(error.message);
  pronto();
}

export async function alternarIaPasta(id: string, ativa: boolean) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("drive_pastas").update({ ia_ativa: ativa }).eq("id", uuid.parse(id));
  if (error) throw new Error(error.message);
  pronto();
}

// Apagar pasta: os arquivos dela (e das subpastas) vão para a lixeira; as pastas somem.
export async function apagarPasta(id: string) {
  const supabase = await supabaseServer();
  const ids = [uuid.parse(id)];
  for (let i = 0; i < ids.length && ids.length < 2000; i++) {
    const { data } = await supabase.from("drive_pastas").select("id").eq("pai_id", ids[i]);
    (data ?? []).forEach((p) => ids.push(p.id));
  }
  const { error: e1 } = await supabase.from("drive_arquivos").update({ lixeira_em: new Date().toISOString(), pasta_id: null }).in("pasta_id", ids);
  if (e1) throw new Error(e1.message);
  const { error } = await supabase.from("drive_pastas").delete().eq("id", ids[0]);
  if (error) throw new Error(error.message);
  pronto();
}

const Detalhes = z.object({
  nome: nomeOk.optional(),
  pasta_id: uuid.nullable().optional(),
  descricao: z.string().max(2000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
  pessoas: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  favorito: z.boolean().optional(),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});
export async function editarArquivo(id: string, dados: unknown) {
  const supabase = await supabaseServer();
  const d = Detalhes.parse(dados);
  const { error } = await supabase.from("drive_arquivos").update(d).eq("id", uuid.parse(id));
  if (error) throw new Error(error.message);
  pronto();
}

export async function moverArquivos(ids: string[], pasta: string | null) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("drive_arquivos").update({ pasta_id: pasta ? uuid.parse(pasta) : null }).in("id", z.array(uuid).max(500).parse(ids));
  if (error) throw new Error(error.message);
  pronto();
}

export async function lixeira(ids: string[], colocar: boolean) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("drive_arquivos").update({ lixeira_em: colocar ? new Date().toISOString() : null }).in("id", z.array(uuid).max(500).parse(ids));
  if (error) throw new Error(error.message);
  pronto();
}

// Apaga de vez (do índice e do R2). Só arquivos que já estão na lixeira.
export async function apagarDeVez(ids: string[]) {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("drive_arquivos").select("id,chave,chave_mini").in("id", z.array(uuid).max(500).parse(ids)).not("lixeira_em", "is", null);
  for (const a of data ?? []) {
    await apagarObjeto(a.chave);
    if (a.chave_mini) await apagarObjeto(a.chave_mini);
  }
  const { error } = await supabase.from("drive_arquivos").delete().in("id", (data ?? []).map((a) => a.id));
  if (error) throw new Error(error.message);
  pronto();
}

export async function analisarDeNovo(id: string) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada.");
  const { data: a } = await supabase.from("drive_arquivos").select("id,nome,mime,chave,chave_mini,tamanho").eq("id", uuid.parse(id)).single();
  if (!a || !iaSuporta(a)) throw new Error("Este tipo de arquivo não passa pela IA.");
  await supabase.from("drive_arquivos").update({ status_ia: "pendente" }).eq("id", a.id);
  after(() => analisarArquivo(clienteParaDepois(supabase, user.id, db), a));
  pronto();
}

// Envio que falhou no meio: tira a reserva do índice (o arquivo não chegou ao R2).
export async function cancelarEnvio(id: string) {
  const supabase = await supabaseServer();
  await supabase.from("drive_arquivos").delete().eq("id", uuid.parse(id)).eq("status", "enviando");
}

// ── Anexos: arquivos do Drive ligados a tarefas ──
export type TarefaCurta = { id: number; titulo: string; prazo: string | null; concluida: boolean };

/** Para o visualizador: as tarefas ligadas a este arquivo e as 3 últimas criadas e abertas. */
export async function tarefasDoArquivo(arquivoId: string) {
  const supabase = await supabaseServer();
  const [{ data: links }, { data: recentes }] = await Promise.all([
    supabase.from("tarefa_arquivos").select("tarefas(id,titulo,prazo,concluida)").eq("arquivo_id", uuid.parse(arquivoId)),
    supabase.from("tarefas").select("id,titulo,prazo,concluida").eq("concluida", false).order("criado_em", { ascending: false }).limit(3),
  ]);
  const vinculadas = (links ?? []).map((l) => (Array.isArray(l.tarefas) ? l.tarefas[0] : l.tarefas) as TarefaCurta | null).filter((t): t is TarefaCurta => !!t);
  return { vinculadas, recentes: (recentes ?? []) as TarefaCurta[] };
}

export async function buscarTarefas(q: string) {
  const supabase = await supabaseServer();
  const termo = z.string().trim().max(100).parse(q).replace(/[%_,()]/g, " ");
  if (!termo) return [] as TarefaCurta[];
  const { data } = await supabase.from("tarefas").select("id,titulo,prazo,concluida").ilike("titulo", `%${termo}%`)
    .order("concluida").order("criado_em", { ascending: false }).limit(10);
  return (data ?? []) as TarefaCurta[];
}

export async function vincularTarefa(arquivoId: string, tarefaId: number, ligar: boolean) {
  const supabase = await supabaseServer();
  const a = uuid.parse(arquivoId), t = z.number().int().parse(tarefaId);
  if (ligar) {
    // só liga o que é seu (as duas pontas passam pelo RLS)
    const [{ data: arq }, { data: tar }] = await Promise.all([
      supabase.from("drive_arquivos").select("id").eq("id", a).maybeSingle(),
      supabase.from("tarefas").select("id").eq("id", t).maybeSingle(),
    ]);
    if (!arq || !tar) throw new Error("Arquivo ou tarefa não encontrados.");
    const { error } = await supabase.from("tarefa_arquivos").upsert({ arquivo_id: a, tarefa_id: t }, { onConflict: "tarefa_id,arquivo_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("tarefa_arquivos").delete().eq("arquivo_id", a).eq("tarefa_id", t);
    if (error) throw new Error(error.message);
  }
  revalidatePath("/", "layout");
}

/** Para o editor de tarefa: os arquivos anexados, com miniatura. */
export async function anexosDaTarefa(tarefaId: number) {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("tarefa_arquivos").select("drive_arquivos(id,nome,mime,chave_mini,lixeira_em)").eq("tarefa_id", z.number().int().parse(tarefaId)).order("criado_em");
  const arqs = (data ?? []).map((l) => (Array.isArray(l.drive_arquivos) ? l.drive_arquivos[0] : l.drive_arquivos) as { id: string; nome: string; mime: string; chave_mini: string | null; lixeira_em: string | null } | null)
    .filter((a): a is NonNullable<typeof a> => !!a && !a.lixeira_em);
  return Promise.all(arqs.map(async (a) => ({ id: a.id, nome: a.nome, mime: a.mime, mini: a.chave_mini ? await linkAssinado(a.chave_mini, "GET", 3600, { tipo: "image/jpeg" }) : null })));
}

/** Fotos antigas com GPS e sem nome de lugar: preenche um lote (~25 s) e diz quantas faltam. */
export async function preencherLugares() {
  const supabase = await supabaseServer();
  const inicio = Date.now();
  let feitos = 0;
  while (Date.now() - inicio < 25_000) {
    const { data } = await supabase.from("drive_arquivos").select("id,lat,lng").not("lat", "is", null).is("lugar", null).is("lixeira_em", null).limit(10);
    if (!data?.length) break;
    for (const a of data) {
      const consultou = await preencherLugar(supabase, a);
      feitos++;
      if (consultou) await new Promise((ok) => setTimeout(ok, 1100)); // o Nominatim pede 1 consulta por segundo
      if (Date.now() - inicio > 25_000) break;
    }
  }
  const { count } = await supabase.from("drive_arquivos").select("id", { count: "exact", head: true }).not("lat", "is", null).is("lugar", null).is("lixeira_em", null);
  return { feitos, faltam: count ?? 0 };
}

/** Arquivos completos (com miniatura assinada) para a lista e o visualizador do mapa. */
export async function arquivosPorIds(ids: string[]): Promise<ArquivoTela[]> {
  const lista = z.array(uuid).max(120).parse(ids);
  if (!lista.length) return [];
  const supabase = await supabaseServer();
  const campos = "id,nome,mime,tamanho,chave_mini,largura,altura,tirada_em,status_ia,descricao,tags,pessoas,doc_tipo,vencimento,favorito,lixeira_em,pasta_id,criado_em,lat,lng";
  let r: { data: unknown[] | null; error: unknown } = await supabase.from("drive_arquivos").select(campos + ",lugar").in("id", lista);
  if (r.error) r = await supabase.from("drive_arquivos").select(campos).in("id", lista); // antes da migração 0016
  const por = new Map(((r.data ?? []) as unknown as (Omit<ArquivoTela, "mini"> & { chave_mini: string | null })[]).map((a) => [a.id, a]));
  return Promise.all(lista.filter((id) => por.has(id)).map(async (id) => {
    const { chave_mini, ...a } = por.get(id)!;
    return { ...a, mini: chave_mini ? await linkAssinado(chave_mini, "GET", 3600, { tipo: "image/jpeg" }) : null } as ArquivoTela;
  }));
}

/** Fotos já enviadas sem GPS gravado no banco: lê o EXIF do original no R2 (só o começo do arquivo),
 *  em lotes, andando pelo id. Devolve o próximo cursor (null = terminou). */
export async function lerGpsAntigas(depois: string | null) {
  const supabase = await supabaseServer();
  const exifr = (await import("exifr")).default;
  let q = supabase.from("drive_arquivos").select("id,chave,tirada_em").like("mime", "image/%").is("lat", null).eq("status", "pronto").is("lixeira_em", null).order("id").limit(40);
  if (depois) q = q.gt("id", uuid.parse(depois));
  const { data } = await q;
  const lista = data ?? [];
  let achadas = 0, i = 0;
  const ok = (v: unknown) => typeof v === "number" && isFinite(v) && v !== 0;
  async function trabalhador() {
    while (i < lista.length) {
      const a = lista[i++];
      try {
        const buf = await lerInicio(a.chave);
        if (!buf) continue;
        const [g, e] = await Promise.all([exifr.gps(buf).catch(() => null), a.tirada_em ? null : exifr.parse(buf, { pick: ["DateTimeOriginal", "CreateDate"] }).catch(() => null)]);
        const mudar: Record<string, unknown> = {};
        if (ok(g?.latitude) && ok(g?.longitude)) { mudar.lat = g!.latitude; mudar.lng = g!.longitude; achadas++; }
        const d = e?.DateTimeOriginal ?? e?.CreateDate;
        if (d instanceof Date && !isNaN(+d)) mudar.tirada_em = d.toISOString();
        if (Object.keys(mudar).length) await supabase.from("drive_arquivos").update(mudar).eq("id", a.id);
      } catch (err) { console.error("gps", a.id, err); }
    }
  }
  await Promise.all(Array.from({ length: 8 }, trabalhador));
  return { lidas: lista.length, achadas, proximo: lista.length === 40 ? lista.at(-1)!.id : null };
}
