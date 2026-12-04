import { supabaseServer } from "./supabase/server";

export type Conta = {
  id: number; nome: string; dono: "César" | "Ana" | "Casal"; tipo: "liquido" | "fixo"; ordem: number; ativa: boolean;
  moeda: "BRL" | "USD";
  saldo: number | null;          // sempre em reais
  saldo_mes: string | null;
  saldo_moeda: number | null;    // em US$, nas contas em dólar
  cotacao: number | null;        // dólar usado na conversão
};
export type Hist = { mes: string; liquido: number; fixo: number };
export type Meta = { id: number; ano: number; meta: number; realizado: number | null };
export type Cenario = { id: number; nome: string; liquido: number; verbas: number; seguro: number; total: number; ordem: number; demitidos: "nenhum" | "cesar" | "ana" | "ambos"; vender_fixos: boolean };
export type Pontos = { id: number; programa: string; pontos: number; obs: string | null };
export type Config = { custo_mensal: number; meta_valor: number; meta_ano: number; planilha_id: string | null };

export const CONFIG_PADRAO: Config = { custo_mensal: 18000, meta_valor: 2500000, meta_ano: 2027, planilha_id: null };

export async function carregarPatrimonio() {
  const supabase = await supabaseServer();
  const [cfg, contas, saldos, hist, metas, cen, pts] = await Promise.all([
    supabase.from("pat_config").select("custo_mensal,meta_valor,meta_ano,planilha_id").maybeSingle(),
    supabase.from("pat_contas").select("id,nome,dono,tipo,ordem,ativa,moeda").order("tipo").order("ordem").order("nome"),
    supabase.from("pat_saldos").select("conta_id,mes,valor,valor_moeda,cotacao").order("mes", { ascending: false }),
    supabase.from("pat_historico").select("mes,liquido,fixo").order("mes"),
    supabase.from("pat_metas").select("id,ano,meta,realizado").order("ano"),
    supabase.from("pat_cenarios").select("id,nome,liquido,verbas,seguro,total,ordem,demitidos,vender_fixos").order("ordem"),
    supabase.from("pat_pontos").select("id,programa,pontos,obs").order("pontos", { ascending: false }),
  ]);
  // último saldo de cada conta
  const ultimo = new Map<number, { mes: string; valor: number; moeda: number | null; cotacao: number | null }>();
  for (const s of saldos.data ?? []) if (!ultimo.has(s.conta_id))
    ultimo.set(s.conta_id, { mes: s.mes, valor: Number(s.valor), moeda: s.valor_moeda == null ? null : Number(s.valor_moeda), cotacao: s.cotacao == null ? null : Number(s.cotacao) });
  const num = <T extends Record<string, unknown>>(o: T, ks: (keyof T)[]) => { const r = { ...o }; ks.forEach((k) => { if (r[k] != null) (r[k] as unknown) = Number(r[k]); }); return r; };
  return {
    config: cfg.data ? (num(cfg.data, ["custo_mensal", "meta_valor"]) as Config) : CONFIG_PADRAO,
    contas: (contas.data ?? []).map((c) => {
      const u = ultimo.get(c.id);
      return { ...c, moeda: c.moeda ?? "BRL", saldo: u?.valor ?? null, saldo_mes: u?.mes ?? null, saldo_moeda: u?.moeda ?? null, cotacao: u?.cotacao ?? null };
    }) as Conta[],
    historico: (hist.data ?? []).map((h) => num(h, ["liquido", "fixo"])) as Hist[],
    metas: (metas.data ?? []).map((m) => num(m, ["meta", "realizado"])) as Meta[],
    cenarios: (cen.data ?? []).map((c) => num(c, ["liquido", "verbas", "seguro", "total"])) as Cenario[],
    pontos: (pts.data ?? []).map((p) => num(p, ["pontos"])) as Pontos[],
  };
}

// Indicadores públicos, atualizados de hora em hora (servidor). Falhas viram "—".
export async function indicadores() {
  const get = async (url: string) => {
    try { const r = await fetch(url, { next: { revalidate: 3600 } }); return r.ok ? await r.json() : null; } catch { return null; }
  };
  const [selic, moedas, ibov, usdYahoo, eurYahoo] = await Promise.all([
    get("https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json"),
    get("https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL"),
    ibovespa(),
    yahoo("BRL=X"),
    yahoo("EURBRL=X"),
  ]);
  // dólar: AwesomeAPI → Yahoo → PTAX do Banco Central (último dia útil)
  let dolar = moedas?.USDBRL?.bid ? Number(moedas.USDBRL.bid) : usdYahoo?.preco ?? null;
  let dolarVar = moedas?.USDBRL?.pctChange != null ? Number(moedas.USDBRL.pctChange) : usdYahoo?.variacao ?? null;
  if (!dolar) {
    const ptax = await get("https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/2?formato=json");
    const v = (ptax ?? []).map((x: { valor: string }) => Number(String(x.valor).replace(",", ".")));
    if (v.length) { dolar = v.at(-1); dolarVar = v.length > 1 ? (v[1] / v[0] - 1) * 100 : null; }
  }
  return {
    dolarVar, ibov,
    selic: selic?.[0]?.valor ? Number(String(selic[0].valor).replace(",", ".")) : null,
    dolar,
    euro: moedas?.EURBRL?.bid ? Number(moedas.EURBRL.bid) : eurYahoo?.preco ?? null,
  };
}


async function yahoo(simbolo: string): Promise<{ preco: number; variacao: number | null } | null> {
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(simbolo)}?range=5d&interval=1d`, { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 900 } });
    const m = r.ok ? (await r.json())?.chart?.result?.[0]?.meta : null;
    return m?.regularMarketPrice ? { preco: m.regularMarketPrice, variacao: m.chartPreviousClose ? (m.regularMarketPrice / m.chartPreviousClose - 1) * 100 : null } : null;
  } catch { return null; }
}

// Ibovespa (pontos e variação do dia). Yahoo Finance; brapi como reserva. Atualiza a cada 15 min.
async function ibovespa(): Promise<{ pontos: number; variacao: number | null } | null> {
  try {
    const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/%5EBVSP?range=5d&interval=1d", { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 900 } });
    const m = r.ok ? (await r.json())?.chart?.result?.[0]?.meta : null;
    if (m?.regularMarketPrice) return { pontos: m.regularMarketPrice, variacao: m.chartPreviousClose ? ((m.regularMarketPrice / m.chartPreviousClose) - 1) * 100 : null };
  } catch { /* reserva */ }
  try {
    const r = await fetch("https://brapi.dev/api/quote/%5EBVSP", { next: { revalidate: 900 } });
    const q = r.ok ? (await r.json())?.results?.[0] : null;
    if (q?.regularMarketPrice) return { pontos: q.regularMarketPrice, variacao: q.regularMarketChangePercent ?? null };
  } catch { /* sem dado */ }
  return null;
}
