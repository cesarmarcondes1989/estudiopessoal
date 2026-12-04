import { db } from "@/lib/estudio/supabase";
import { comoUsuario } from "@/lib/agente/escopo";
import { donoDaChave } from "@/lib/estudio/tokens";
import { lerMedidas, lerSono } from "@/lib/saude/sono";

// Recebe o sono (e, se vier, FC em repouso, saturação e respiração) que o Atalho do iPhone lê do
// Apple Saúde. Autenticação: "Authorization: Bearer <chave>" gerada na tela Saúde.
// Responde em texto curto, para o Atalho mostrar numa notificação.

const texto = (msg: string, status = 200) => new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
const campo = (v: unknown) => (typeof v === "string" ? v : Array.isArray(v) ? v.map(String).join("\n") : "").slice(0, 400_000);
const hm = (h: number) => `${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

export async function POST(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return texto("O Estúdio ainda não tem a SUPABASE_SERVICE_ROLE_KEY na Vercel.", 503);
  const chave = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const uid = await donoDaChave(chave, "saude").catch(() => null);
  if (!uid) return texto("Chave inválida. Gere outra na tela Saúde do Estúdio e cole no Atalho.", 401);

  let corpo: Record<string, unknown> = {};
  const tipo = req.headers.get("content-type") ?? "";
  if (tipo.includes("json")) corpo = await req.json().catch(() => ({}));
  else if (tipo.includes("form")) corpo = Object.fromEntries((await req.formData()).entries());
  else corpo = { sono: await req.text() };

  const { noites, ignoradas } = lerSono(campo(corpo.sono));
  const fc = lerMedidas(campo(corpo.fc_repouso), { noturno: false });
  const spo2 = lerMedidas(campo(corpo.spo2), { noturno: true, porcentagem: true });
  const resp = lerMedidas(campo(corpo.resp), { noturno: true });

  const dias = new Map<string, Record<string, unknown>>();
  const pega = (d: string) => dias.get(d) ?? (dias.set(d, { dia: d, fonte: "apple" }), dias.get(d)!);
  noites.forEach((n) => Object.assign(pega(n.dia), n));
  fc.forEach((v, d) => (pega(d).fc_repouso = v));
  spo2.forEach((v, d) => (pega(d).spo2_media = v));
  resp.forEach((v, d) => (pega(d).resp_media = v));
  if (!dias.size && !campo(corpo.sono).trim()) return texto("O campo “sono” chegou vazio. No Atalho, o Combinar Texto tem que vir ANTES do Obter Conteúdo do URL, e o campo sono = Texto Combinado.");
  if (!dias.size) return texto(ignoradas ? `Recebi ${ignoradas} linha(s), mas não entendi as datas. No Atalho, formate Data de Início e Data de Término como ISO 8601.` : "Nada de sono nos últimos dias no Apple Saúde.");

  const sb = comoUsuario(db(), uid);
  // cada dia só grava os campos que vieram (não apaga o que já existe)
  for (const linha of dias.values()) {
    const { error } = await sb.from("saude_sono").upsert(linha, { onConflict: "user_id,dia" });
    if (error) return texto(`Não consegui salvar: ${error.message.includes("column") ? "rode a migração 0017_atalho_sono.sql no Supabase" : error.message}`, 500);
  }

  const ult = [...noites].sort((a, b) => b.dia.localeCompare(a.dia))[0];
  if (!ult) return texto(`Salvei ${dias.size} dia(s) de medidas.`);
  const fases = [ult.profundo_min != null && `profundo ${ult.profundo_min} min`, ult.rem_min != null && `REM ${ult.rem_min} min`].filter(Boolean).join(", ");
  return texto(`😴 Noite de ${ult.dia.split("-").reverse().slice(0, 2).join("/")}: ${hm(ult.horas)} dormindo${fases ? ` (${fases})` : ""}. ${noites.length > 1 ? `Atualizei ${noites.length} noites.` : ""}`.trim());
}
