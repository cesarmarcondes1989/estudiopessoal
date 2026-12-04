// Atividades: zonas de FC, carga de treino (TRIMP) e forma (condicionamento, fadiga e equilíbrio).
// Tudo calculado aqui, por fórmulas de treino; os dados do Strava não vão para nenhuma IA.

export const FC_MAX_PADRAO = 177;   // teste ergométrico de 03/12/2026 (use o perfil da Saúde para mudar)
export const FC_REP_PADRAO = 55;

export type Zona = { n: number; nome: string; de: number; ate: number; para: string };
export function zonas(fcMax: number): Zona[] {
  const z = (p: number) => Math.round(fcMax * p);
  return [
    { n: 1, nome: "Recuperação", de: z(0.5), ate: z(0.6), para: "soltar as pernas" },
    { n: 2, nome: "Base", de: z(0.6), ate: z(0.7), para: "pedal longo, constrói o motor" },
    { n: 3, nome: "Tempo", de: z(0.7), ate: z(0.8), para: "ritmo firme" },
    { n: 4, nome: "Limiar", de: z(0.8), ate: z(0.9), para: "intervalos de 8–20 min" },
    { n: 5, nome: "VO₂ máx", de: z(0.9), ate: fcMax, para: "tiros de 2–5 min" },
  ];
}
export const zonaDe = (fc: number, fcMax: number) => (fc >= fcMax * 0.9 ? 5 : fc >= fcMax * 0.8 ? 4 : fc >= fcMax * 0.7 ? 3 : fc >= fcMax * 0.6 ? 2 : 1);

/** Segundos em cada zona a partir da série de FC do Strava (time em s, heartrate em bpm). */
export function tempoNasZonas(tempo: number[], fc: number[], fcMax: number): number[] {
  const out = [0, 0, 0, 0, 0];
  for (let i = 1; i < Math.min(tempo.length, fc.length); i++) {
    const dt = tempo[i] - tempo[i - 1];
    if (dt > 0 && dt < 30 && fc[i] > 40) out[zonaDe(fc[i], fcMax) - 1] += dt;
  }
  return out;
}

/** TRIMP de Banister (homens): minutos × FC de reserva × 0,64·e^(1,92·FC de reserva). */
export function trimp(minutos: number, fcMedia: number | null, fcMax: number, fcRep: number) {
  if (!fcMedia || minutos <= 0) return null;
  const r = Math.min(Math.max((fcMedia - fcRep) / (fcMax - fcRep), 0), 1);
  return Math.round(minutos * r * 0.64 * Math.exp(1.92 * r) * 10) / 10;
}

export type Dia = { dia: string; carga: number };
/** Condicionamento (42 dias), fadiga (7 dias) e equilíbrio = condicionamento − fadiga. */
export function forma(atividades: { inicio: string; trimp: number | null }[], hoje = new Date()) {
  const porDia = new Map<string, number>();
  for (const a of atividades) {
    const d = new Date(a.inicio).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    porDia.set(d, (porDia.get(d) ?? 0) + (a.trimp ?? 0));
  }
  let ctl = 0, atl = 0;
  const serie: { dia: string; ctl: number; atl: number; tsb: number; carga: number }[] = [];
  const inicio = new Date(hoje); inicio.setDate(inicio.getDate() - 180);
  for (const d = new Date(inicio); d <= hoje; d.setDate(d.getDate() + 1)) {
    const dia = d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const c = porDia.get(dia) ?? 0;
    const tsb = ctl - atl; // equilíbrio de hoje usa os valores de ontem
    ctl += (c - ctl) / 42; atl += (c - atl) / 7;
    serie.push({ dia, ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, tsb: Math.round(tsb * 10) / 10, carga: c });
  }
  const ult = serie.at(-1)!;
  const estado = ult.tsb < -30 ? { rotulo: "Muito cansado", dica: "carga bem acima do normal: descanse ou só Z1 por 2–3 dias", cor: "dn" }
    : ult.tsb < -10 ? { rotulo: "Treinando forte", dica: "cansaço produtivo; mantenha a base, sem exagerar na intensidade", cor: "" }
    : ult.tsb <= 10 ? { rotulo: "Equilibrado", dica: "boa hora para um treino de qualidade (Z4/Z5)", cor: "up" }
    : { rotulo: "Descansado", dica: "fresco: ótimo para um treino forte ou prova; parado demais perde condicionamento", cor: "up" };
  return { condicionamento: ult.ctl, fadiga: ult.atl, equilibrio: ult.tsb, estado, serie };
}

export type Treino = { dia: string; titulo: string; detalhe: string; zona: number; minutos: number };
/** Plano da semana polarizado (≈80% fácil, 20% forte), na medida do volume recente e do estado. */
export function planoSemana(opts: { horasSemana: number; equilibrio: number; fcMax: number; criseRecente: boolean; frio: boolean }): Treino[] {
  const z = zonas(opts.fcMax), f = (n: number) => `${z[n - 1].de}–${z[n - 1].ate} bpm`;
  // volume alvo: o que vem fazendo, +5% se está bem, −20% se está muito cansado
  const base = Math.max(3, opts.horasSemana || 4);
  const alvo = base * (opts.equilibrio < -30 ? 0.8 : opts.equilibrio > 5 ? 1.05 : 1);
  const min = (fr: number) => Math.round((alvo * 60 * fr) / 5) * 5;
  const pegarLeve = opts.equilibrio < -30 || opts.criseRecente;
  const aquec = opts.frio ? "Aquecimento longo (20 min) por causa do frio. " : "Aquecimento de 15 min. ";
  return [
    { dia: "Segunda", titulo: "Descanso ou Z1", detalhe: `Pedal leve ${f(1)} ou folga total.`, zona: 1, minutos: min(0.07) },
    pegarLeve
      ? { dia: "Terça", titulo: "Z2 contínuo", detalhe: `Sem intensidade esta semana (${opts.criseRecente ? "teve crise recente" : "carga alta"}). Ritmo de conversa: ${f(2)}.`, zona: 2, minutos: min(0.14) }
      : { dia: "Terça", titulo: "Limiar: 3 × 10 min em Z4", detalhe: `${aquec}3 blocos de 10 min a ${f(4)}, com 5 min em Z1 entre eles. Solta no fim.`, zona: 4, minutos: min(0.15) },
    { dia: "Quarta", titulo: "Z2 base", detalhe: `Contínuo a ${f(2)}. Se a FC subir na subida, alivie.`, zona: 2, minutos: min(0.17) },
    pegarLeve
      ? { dia: "Quinta", titulo: "Z1 + cadência", detalhe: `Leve a ${f(1)}, com 6 × 1 min de giro alto (100+ rpm).`, zona: 1, minutos: min(0.1) }
      : { dia: "Quinta", titulo: "VO₂: 5 × 3 min em Z5", detalhe: `${aquec}5 tiros de 3 min a ${f(5)}, com 3 min leves entre eles.`, zona: 5, minutos: min(0.12) },
    { dia: "Sexta", titulo: "Descanso", detalhe: "Folga. Alongamento ou caminhada.", zona: 0, minutos: 0 },
    { dia: "Sábado", titulo: "Longo em Z2", detalhe: `O pedal mais longo da semana a ${f(2)}. Pode ter trechos curtos de Z3 (${f(3)}).`, zona: 2, minutos: min(0.3) },
    { dia: "Domingo", titulo: "Z2 moderado", detalhe: `Contínuo a ${f(2)}.`, zona: 2, minutos: min(0.15) },
  ];
}
