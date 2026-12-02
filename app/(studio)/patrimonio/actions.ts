"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { indicadores } from "@/lib/patrimonio";

const n = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim().replace(/[A-Za-z$\s]/g, "");
  if (!s) return null;
  // aceita "1.234,56" e "1234.56"
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const x = Number(norm);
  return Number.isFinite(x) ? x : null;
};
const ok = (error: { message: string } | null) => { if (error) throw new Error(error.message); };
const pronto = () => revalidatePath("/", "layout");

// ── Fechar o mês: grava o saldo de cada conta e o total do mês ──
// Dólar do dia (mesma fonte dos indicadores do Patrimônio).
async function dolarHoje(): Promise<number | null> {
  return (await indicadores()).dolar;
}

// Converte o que foi digitado: contas em dólar recebem US$ e viram reais com o dólar do dia.
type LinhaSaldo = { conta_id: number; mes: string; valor: number; valor_moeda: number | null; cotacao: number | null };
function linhaSaldo(conta: { id: number; moeda?: string | null }, mes: string, digitado: number, dolar: number | null): LinhaSaldo {
  if (conta.moeda !== "USD") return { conta_id: conta.id, mes, valor: digitado, valor_moeda: null, cotacao: null };
  if (!dolar) throw new Error("Não consegui a cotação do dólar agora. Tente de novo em instantes.");
  return { conta_id: conta.id, mes, valor: Math.round(digitado * dolar * 100) / 100, valor_moeda: digitado, cotacao: dolar };
}

// Refaz o total do mês: o último saldo de cada conta ativa até aquele mês.
async function recalcularMes(supabase: Awaited<ReturnType<typeof supabaseServer>>, mes: string) {
  const [{ data: contas }, { data: saldos }] = await Promise.all([
    supabase.from("pat_contas").select("id,tipo").eq("ativa", true),
    supabase.from("pat_saldos").select("conta_id,mes,valor").lte("mes", mes).order("mes", { ascending: false }),
  ]);
  const ult = new Map<number, number>();
  for (const s of saldos ?? []) if (!ult.has(s.conta_id)) ult.set(s.conta_id, Number(s.valor));
  let liquido = 0, fixo = 0;
  for (const c of contas ?? []) { const v = ult.get(c.id) ?? 0; if (c.tipo === "liquido") liquido += v; else fixo += v; }
  ok((await supabase.from("pat_historico").upsert({ mes, liquido, fixo }, { onConflict: "user_id,mes" })).error);
}

export async function fecharMes(_: string | null, form: FormData): Promise<string | null> {
  const mes = String(form.get("mes") ?? "");
  if (!/^\d{4}-\d{2}-01$/.test(mes)) return "Mês inválido.";
  const supabase = await supabaseServer();
  const { data: contas } = await supabase.from("pat_contas").select("id,tipo,moeda").eq("ativa", true);
  const temDolar = (contas ?? []).some((c) => c.moeda === "USD");
  const dolar = temDolar ? await dolarHoje() : null;
  const linhas: LinhaSaldo[] = [];
  try {
    for (const c of contas ?? []) {
      const v = n(form.get(`c${c.id}`));
      if (v != null) linhas.push(linhaSaldo(c, mes, v, dolar));
    }
  } catch (e) { return (e as Error).message; }
  if (!linhas.length) return "Preencha pelo menos um saldo.";
  ok((await supabase.from("pat_saldos").upsert(linhas, { onConflict: "conta_id,mes" })).error);
  await recalcularMes(supabase, mes);
  pronto();
  return "ok";
}

// Edita uma conta (nome, dono, tipo, moeda) e, se informado, o saldo do último mês dela.
export async function editarConta(_: string | null, form: FormData): Promise<string | null> {
  const supabase = await supabaseServer();
  const id = Number(form.get("id"));
  if (!id) return "Conta inválida.";
  const nome = String(form.get("nome") ?? "").trim();
  if (!nome) return "Dê um nome para a conta.";
  const dono = String(form.get("dono")), tipo = String(form.get("tipo")), moeda = form.get("moeda") === "USD" ? "USD" : "BRL";
  if (!["César", "Ana", "Casal"].includes(dono) || !["liquido", "fixo"].includes(tipo)) return "Dados inválidos.";
  const { error } = await supabase.from("pat_contas").update({ nome, dono, tipo, moeda }).eq("id", id);
  if (error) return error.message;

  const v = n(form.get("saldo"));
  if (v != null) {
    const { data: u } = await supabase.from("pat_saldos").select("mes").eq("conta_id", id).order("mes", { ascending: false }).limit(1).maybeSingle();
    const { data: h } = await supabase.from("pat_historico").select("mes").order("mes", { ascending: false }).limit(1).maybeSingle();
    const mes = u?.mes ?? h?.mes ?? new Date().toISOString().slice(0, 7) + "-01";
    try {
      const linha = linhaSaldo({ id, moeda }, mes, v, moeda === "USD" ? await dolarHoje() : null);
      ok((await supabase.from("pat_saldos").upsert(linha, { onConflict: "conta_id,mes" })).error);
    } catch (e) { return (e as Error).message; }
    await recalcularMes(supabase, mes);
  } else {
    // mudou o tipo ou arquivou: o total do último mês muda junto
    const { data: h } = await supabase.from("pat_historico").select("mes").order("mes", { ascending: false }).limit(1).maybeSingle();
    if (h?.mes) await recalcularMes(supabase, h.mes);
  }
  pronto();
  return "ok";
}

export async function salvarConfig(form: FormData) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  ok((await supabase.from("pat_config").upsert({
    user_id: user!.id,
    custo_mensal: n(form.get("custo_mensal")) ?? 0,
    meta_valor: n(form.get("meta_valor")) ?? 0,
    meta_ano: Number(form.get("meta_ano")) || new Date().getFullYear() + 1,
    planilha_id: extrairIdPlanilha(String(form.get("planilha_id") ?? "")) || null,
    atualizado_em: new Date().toISOString(),
  })).error);
  pronto();
}

export async function salvarConta(form: FormData) {
  const supabase = await supabaseServer();
  const id = Number(form.get("id")) || null;
  const row = { nome: String(form.get("nome") ?? "").trim(), dono: String(form.get("dono")), tipo: String(form.get("tipo")), moeda: form.get("moeda") === "USD" ? "USD" : "BRL", ordem: Number(form.get("ordem")) || 0 };
  if (!row.nome) return;
  ok((id ? await supabase.from("pat_contas").update(row).eq("id", id) : await supabase.from("pat_contas").insert(row)).error);
  pronto();
}
export async function alternarConta(id: number, ativa: boolean) {
  const supabase = await supabaseServer();
  ok((await supabase.from("pat_contas").update({ ativa }).eq("id", id)).error);
  const { data: h } = await supabase.from("pat_historico").select("mes").order("mes", { ascending: false }).limit(1).maybeSingle();
  if (h?.mes) await recalcularMes(supabase, h.mes);
  pronto();
}

export async function salvarMeta(form: FormData) {
  const supabase = await supabaseServer();
  const ano = Number(form.get("ano")), meta = n(form.get("meta"));
  if (!ano || meta == null) return;
  ok((await supabase.from("pat_metas").upsert({ ano, meta, realizado: n(form.get("realizado")) }, { onConflict: "user_id,ano" })).error);
  pronto();
}
export async function apagarMeta(id: number) {
  const supabase = await supabaseServer();
  ok((await supabase.from("pat_metas").delete().eq("id", id)).error);
  pronto();
}

export async function salvarCenario(form: FormData) {
  const supabase = await supabaseServer();
  const id = Number(form.get("id")) || null;
  const verbas = n(form.get("verbas")) ?? 0, seguro = n(form.get("seguro")) ?? 0;
  const d = String(form.get("demitidos") ?? "nenhum");
  const demitidos = ["nenhum", "cesar", "ana", "ambos"].includes(d) ? d : "nenhum";
  const row = { nome: String(form.get("nome") ?? "").trim() || "Cenário", verbas, seguro, demitidos, vender_fixos: form.get("vender_fixos") === "on" };
  ok((id ? await supabase.from("pat_cenarios").update(row).eq("id", id) : await supabase.from("pat_cenarios").insert({ ...row, ordem: Number(form.get("ordem")) || 0 })).error);
  pronto();
}

export async function apagarCenario(id: number) {
  const supabase = await supabaseServer();
  ok((await supabase.from("pat_cenarios").delete().eq("id", id)).error);
  pronto();
}

export async function salvarPontos(form: FormData) {
  const supabase = await supabaseServer();
  const programa = String(form.get("programa") ?? "").trim();
  if (!programa) return;
  ok((await supabase.from("pat_pontos").upsert({ programa, pontos: n(form.get("pontos")) ?? 0, obs: String(form.get("obs") ?? "") || null, atualizado_em: new Date().toISOString() }, { onConflict: "user_id,programa" })).error);
  pronto();
}
export async function apagarPontos(id: number) {
  const supabase = await supabaseServer();
  ok((await supabase.from("pat_pontos").delete().eq("id", id)).error);
  pronto();
}

// ── Importar a planilha antiga (Patrimonio_Organizado) ──────────────
// Lê as abas pela API pública "gviz" do Google (a planilha precisa estar como
// "qualquer pessoa com o link pode ver"). Usa as mesmas posições de linha do dashboard antigo.
type Tabela = { rows: { c: ({ v: unknown; f?: string } | null)[] }[] };
function extrairIdPlanilha(s: string) {
  const m = s.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  return (m ? m[1] : s).trim();
}
async function aba(id: string, nome: string, range: string): Promise<Tabela> {
  const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:json&headers=0&sheet=${encodeURIComponent(nome)}&range=${range}`;
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`Não consegui ler a aba "${nome}" (HTTP ${r.status}).`);
  const t = await r.text();
  return JSON.parse(t.replace(/^[^(]*\(|\);?\s*$/g, "")).table;
}
const gc = (t: Tabela | null, row: number, col: number) => t?.rows?.[row - 1]?.c?.[col - 1]?.v ?? null;
const gN = (t: Tabela | null, r: number, c: number) => { const v = gc(t, r, c); if (v == null) return null; if (typeof v === "number") return v; const x = Number(String(v).replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")); return Number.isFinite(x) && String(v).match(/\d/) ? x : null; };
const gS = (t: Tabela | null, r: number, c: number) => { const v = gc(t, r, c); return v == null ? null : String(v).trim(); };

const MESES: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
function mesISO(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  let m = s.match(/^date\((\d{4}),(\d{1,2})/);                    // Date(2025,0,1) do gviz
  if (m) return `${m[1]}-${String(+m[2] + 1).padStart(2, "0")}-01`;
  m = s.match(/^([a-zç]{3})[a-zç]*[\s/.-]*(\d{2,4})$/);           // jan/25, janeiro 2025
  if (m && MESES[m[1]]) { const y = m[2].length === 2 ? 2000 + +m[2] : +m[2]; return `${y}-${String(MESES[m[1]]).padStart(2, "0")}-01`; }
  m = s.match(/^(\d{1,2})[/.-](\d{2,4})$/);                       // 01/2025
  if (m) { const y = m[2].length === 2 ? 2000 + +m[2] : +m[2]; return `${y}-${m[1].padStart(2, "0")}-01`; }
  m = s.match(/^(\d{4})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-01`;
  return null;
}

// Quem sai e se vende os bens, deduzido do nome do cenário na planilha ("Só César demitido", "Vender tudo"…)
function pelaPlanilha(nome: string) {
  const vender_fixos = /vend/i.test(nome);
  const demitidos = /ambos/i.test(nome) || vender_fixos ? "ambos" : /c[ée]sar/i.test(nome) ? "cesar" : /\bana\b/i.test(nome) ? "ana" : "nenhum";
  return { demitidos, vender_fixos };
}

export async function importarPlanilha(): Promise<string | null> {
  const supabase = await supabaseServer();
  const { data: cfg } = await supabase.from("pat_config").select("planilha_id").maybeSingle();
  const id = cfg?.planilha_id;
  if (!id) return "Salve o link da planilha na configuração primeiro.";
  try {
    const [tL, tF, tH, tM, tR, tPt] = await Promise.all([
      aba(id, "Ativos Líquidos", "A1:E40"), aba(id, "Patrimônio Fixo", "A1:E30"), aba(id, "Histórico Mensal", "A1:F200"),
      aba(id, "Metas", "A1:I30"), aba(id, "Rescisão", "A1:G30"), aba(id, "Pontos", "A1:C30").catch(() => null),
    ]);
    const pular = ["TOTAL", "ANA", "CÉSAR", "INSTITUIÇÃO", "EM CASA"];
    const lerContas = (t: Tabela, linhas: [number, "César" | "Ana" | "Casal"][], tipo: "liquido" | "fixo") =>
      linhas.map(([r, dono]) => ({ nome: gS(t, r, 2), valor: gN(t, r, 3), dono, tipo }))
        .filter((c) => c.nome && c.valor != null && !pular.some((p) => c.nome!.toUpperCase().includes(p)));
    const contas = [
      ...lerContas(tL, [4, 5, 6, 7, 8, 9, 10].map((r) => [r, "César"] as [number, "César"]), "liquido"),
      ...lerContas(tL, [14, 15, 16, 17].map((r) => [r, "Ana"] as [number, "Ana"]), "liquido"),
      ...(gN(tL, 20, 3) != null ? [{ nome: "Em casa", valor: gN(tL, 20, 3), dono: "Casal" as const, tipo: "liquido" as const }] : []),
      ...lerContas(tF, [[4, "César"], [5, "César"]], "fixo"),
      ...lerContas(tF, [9, 10, 11, 12, 13].map((r) => [r, "Ana"] as [number, "Ana"]), "fixo"),
    ];

    // histórico mensal
    const hist: { mes: string; liquido: number; fixo: number }[] = [];
    let ignorados = 0;
    for (let r = 3; r <= (tH?.rows?.length ?? 0); r++) {
      const rot = gc(tH, r, 2), l = gN(tH, r, 3), f = gN(tH, r, 4);
      if (rot == null || l == null || /←|mês/i.test(String(rot))) continue;
      const mes = mesISO(rot);
      if (!mes) { ignorados++; continue; }
      hist.push({ mes, liquido: Math.round(l), fixo: Math.round(f ?? 0) });
    }

    // contas: cria as que não existem e grava o saldo atual no último mês do histórico (ou no mês corrente)
    const { data: existentes } = await supabase.from("pat_contas").select("id,nome,tipo,dono");
    const chave = (c: { nome: string | null; tipo: string; dono: string }) => `${c.nome}|${c.tipo}|${c.dono}`.toLowerCase();
    const mapa = new Map((existentes ?? []).map((c) => [chave(c), c.id as number]));
    const novas = contas.filter((c) => !mapa.has(chave(c))).map((c, i) => ({ nome: c.nome!, dono: c.dono, tipo: c.tipo, ordem: i }));
    if (novas.length) {
      const { data, error } = await supabase.from("pat_contas").insert(novas).select("id,nome,tipo,dono");
      ok(error);
      (data ?? []).forEach((c) => mapa.set(chave(c), c.id));
    }
    const hoje = new Date();
    const mesRef = hist.at(-1)?.mes ?? `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-01`;
    const saldos = contas.map((c) => ({ conta_id: mapa.get(chave(c))!, mes: mesRef, valor: c.valor! }));
    if (saldos.length) ok((await supabase.from("pat_saldos").upsert(saldos, { onConflict: "conta_id,mes" })).error);
    if (hist.length) ok((await supabase.from("pat_historico").upsert(hist, { onConflict: "user_id,mes" })).error);

    // metas (ano, meta, realizado)
    const metas = [];
    for (let r = 3; r <= (tM?.rows?.length ?? 0); r++) {
      const ano = gN(tM, r, 2), meta = gN(tM, r, 4);
      if (ano && ano > 2000 && ano < 2100 && meta != null) metas.push({ ano: Math.round(ano), meta, realizado: gN(tM, r, 5) });
    }
    if (metas.length) ok((await supabase.from("pat_metas").upsert(metas, { onConflict: "user_id,ano" })).error);

    // cenários de rescisão (linhas 19-21), só se ainda não houver nenhum
    const { count } = await supabase.from("pat_cenarios").select("id", { count: "exact", head: true });
    const cen = [19, 20, 21].map((r, i) => { const nome = gS(tR, r, 2) ?? `Cenário ${i + 1}`; return { nome, liquido: gN(tR, r, 3) ?? 0, verbas: gN(tR, r, 4) ?? 0, seguro: gN(tR, r, 5) ?? 0, total: gN(tR, r, 6) ?? 0, ordem: i, ...pelaPlanilha(nome) }; })
      .filter((c) => c.total > 0);
    if (!count && cen.length) ok((await supabase.from("pat_cenarios").insert(cen)).error);

    // milhas
    const pts = [];
    for (let r = 3; r <= (tPt?.rows?.length ?? 0); r++) {
      const nome = gS(tPt, r, 1);
      if (!nome || /total|item|valor|pontos|posição|observ/i.test(nome)) continue;
      pts.push({ programa: nome, pontos: gN(tPt, r, 2) ?? 0, obs: gS(tPt, r, 3) });
    }
    if (pts.length) ok((await supabase.from("pat_pontos").upsert(pts, { onConflict: "user_id,programa" })).error);

    pronto();
    return `Importado: ${contas.length} contas (${novas.length} novas), ${hist.length} meses de histórico${ignorados ? ` (${ignorados} linhas com mês ilegível foram puladas)` : ""}, ${metas.length} metas, ${cen.length && !count ? cen.length : 0} cenários, ${pts.length} programas de pontos.`;
  } catch (e) {
    return "Erro ao importar: " + (e instanceof Error ? e.message : String(e)) + " Confira se a planilha está como \"qualquer pessoa com o link pode ver\".";
  }
}
