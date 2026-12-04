import { nomeCategoria, type Ambiente, type Refeicao, type Sintoma } from "./comum";

// "Suspeitos": para cada categoria de alimento (e condições do ambiente), compara a chance de ter
// sintoma depois de se expor com a chance de sempre. É pista para levar ao médico, não diagnóstico.

const H = 3600e3;
export const JANELA = { de: 1 * H, ate: 24 * H }; // sintoma de 1 h a 24 h depois de comer

export type Suspeito = { chave: string; nome: string; vezes: number; comSintoma: number; taxa: number; base: number; vezesMais: number; confianca: "baixa" | "média" | "alta" };

function confianca(n: number, vezesMais: number): Suspeito["confianca"] {
  if (n >= 10 && vezesMais >= 1.8) return "alta";
  if (n >= 5 && vezesMais >= 1.4) return "média";
  return "baixa";
}

export type TreinoDia = { inicio: string; trimp: number | null; zonas_s: number[] | null };

export function cruzar(refeicoes: Refeicao[], sintomas: Sintoma[], ambiente: Ambiente[], tipos = ["asma", "alergia", "nariz"], treinos: TreinoDia[] = []) {
  const crises = sintomas.filter((s) => tipos.includes(s.tipo)).map((s) => new Date(s.quando).getTime());
  const teveDepois = (t: number) => crises.some((c) => c - t >= JANELA.de && c - t <= JANELA.ate);

  // base: de todas as refeições, quantas foram seguidas de sintoma
  const marcadas = refeicoes.map((r) => ({ r, hit: teveDepois(new Date(r.quando).getTime()) }));
  const base = marcadas.length ? marcadas.filter((m) => m.hit).length / marcadas.length : 0;

  const porCat = new Map<string, { n: number; hits: number }>();
  for (const { r, hit } of marcadas) for (const c of new Set(r.categorias)) {
    const v = porCat.get(c) ?? { n: 0, hits: 0 }; v.n++; if (hit) v.hits++; porCat.set(c, v);
  }
  const alimentos: Suspeito[] = [...porCat.entries()].filter(([, v]) => v.n >= 3).map(([c, v]) => {
    const taxa = v.hits / v.n, vezesMais = base > 0 ? taxa / base : taxa > 0 ? 2 : 0;
    return { chave: c, nome: nomeCategoria(c), vezes: v.n, comSintoma: v.hits, taxa, base, vezesMais, confianca: confianca(v.n, vezesMais) };
  }).filter((s) => s.vezesMais > 1.15 && s.comSintoma >= 2).sort((a, b) => b.vezesMais * Math.log(1 + b.vezes) - a.vezesMais * Math.log(1 + a.vezes));

  // ambiente: dias com a condição vs. dias sem, e se houve crise no dia
  const diaCrise = new Set(sintomas.filter((s) => tipos.includes(s.tipo)).map((s) => new Date(s.quando).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })));
  const condicoes: [string, string, (a: Ambiente) => boolean | null][] = [
    ["ar_poluido", "Ar poluído (PM2,5 acima de 25)", (a) => (a.pm25 == null ? null : a.pm25 > 25)],
    ["umido", "Dia muito úmido (acima de 80%)", (a) => (a.umidade == null ? null : a.umidade > 80)],
    ["seco", "Dia seco (abaixo de 40%)", (a) => (a.umidade == null ? null : a.umidade < 40)],
    ["frio", "Frio (mínima abaixo de 12 °C)", (a) => (a.temp_min == null ? null : a.temp_min < 12)],
  ];
  const diasComDado = ambiente.length;
  const baseDia = diasComDado ? ambiente.filter((a) => diaCrise.has(a.dia)).length / diasComDado : 0;
  const ambienteSusp: Suspeito[] = condicoes.map(([chave, nome, f]) => {
    const dias = ambiente.filter((a) => f(a) === true);
    const hits = dias.filter((a) => diaCrise.has(a.dia)).length;
    const taxa = dias.length ? hits / dias.length : 0, vezesMais = baseDia > 0 ? taxa / baseDia : taxa > 0 ? 2 : 0;
    return { chave, nome, vezes: dias.length, comSintoma: hits, taxa, base: baseDia, vezesMais, confianca: confianca(dias.length, vezesMais) };
  }).filter((s) => s.vezes >= 3 && s.comSintoma >= 2 && s.vezesMais > 1.15);

  // treinos: crise de 0 a 12 h depois de um treino forte (muito tempo em Z4/Z5 ou carga alta), e treino no frio
  const forte = (t: TreinoDia) => ((t.zonas_s?.[3] ?? 0) + (t.zonas_s?.[4] ?? 0) >= 20 * 60) || (t.trimp ?? 0) >= 150;
  const frioDia = new Set(ambiente.filter((a) => a.temp_min != null && a.temp_min < 12).map((a) => a.dia));
  const dSP = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const depoisTreino = (t: TreinoDia) => { const x = new Date(t.inicio).getTime(); return crises.some((c) => c - x >= 0 && c - x <= 12 * H); };
  const baseTreino = treinos.length ? treinos.filter(depoisTreino).length / treinos.length : 0;
  const treinoSusp: Suspeito[] = ([["treino_forte", "Treino forte (Z4/Z5 ou carga alta)", forte], ["treino_frio", "Treino em dia frio", (t: TreinoDia) => frioDia.has(dSP(t.inicio))]] as const).map(([chave, nome, f]) => {
    const lista = treinos.filter(f), hits = lista.filter(depoisTreino).length;
    const taxa = lista.length ? hits / lista.length : 0, vezesMais = baseTreino > 0 ? taxa / baseTreino : taxa > 0 ? 2 : 0;
    return { chave, nome, vezes: lista.length, comSintoma: hits, taxa, base: baseTreino, vezesMais, confianca: confianca(lista.length, vezesMais) };
  }).filter((s) => s.vezes >= 3 && s.comSintoma >= 2 && s.vezesMais > 1.15);

  return { alimentos, ambiente: [...ambienteSusp, ...treinoSusp], refeicoes: refeicoes.length, crises: crises.length, dias: diasComDado, treinos: treinos.length };
}
