"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { apagarObjeto } from "@/lib/drive/r2";
import { analisarArquivo, iaSuporta } from "@/lib/drive/ia";
import { db } from "@/lib/estudio/supabase";
import { clienteParaDepois } from "@/lib/agente/escopo";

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
