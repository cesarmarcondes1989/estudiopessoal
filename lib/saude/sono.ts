// Interpreta o que o Atalho do iPhone manda: uma linha por amostra do Apple Saúde.
//   sono:  "início|fim|valor"   (valor = Na Cama, Dormindo, Essencial, Profundo, REM, Acordado…)
//   outros: "data|valor"        (FC em repouso, saturação, respiração)
// e junta as amostras de sono em noites (o dia da noite é o dia em que você acordou).

type Fase = "cama" | "dormindo" | "leve" | "profundo" | "rem" | "acordado";
type Amostra = { ini: number; fim: number; fase: Fase };
export type Noite = { dia: string; horas: number; deitou: string; acordou: string; leve_min: number | null; profundo_min: number | null; rem_min: number | null; acordado_min: number | null };

const diaSP = (ms: number) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function fase(v: string): Fase | null {
  const s = semAcento(v);
  if (/acordad|awake|desperto/.test(s)) return "acordado";
  if (/cama|bed/.test(s)) return "cama";
  if (/profund|deep/.test(s)) return "profundo";
  if (/\brem\b/.test(s)) return "rem";
  if (/essencial|principal|leve|core|light/.test(s)) return "leve";
  if (/dorm|asleep|sleep|sono|unspecified|nao especificado/.test(s)) return "dormindo";
  return null;
}

function data(s: string): number | null {
  const t = Date.parse(s.trim());
  return isNaN(t) ? null : t;
}

// quebras de linha em volta da "|" (comuns ao montar o Texto no Atalho) não separam a amostra
const linhas = (txt: string) => txt.replace(/[ \t]*\r?\n?[ \t]*\|[ \t]*\r?\n?[ \t]*/g, "|").split(/\r?\n|;;/).map((l) => l.trim()).filter(Boolean);

// minutos cobertos por um conjunto de intervalos (sem contar sobreposição duas vezes)
function minutos(iv: Amostra[]) {
  const o = [...iv].sort((a, b) => a.ini - b.ini);
  let tot = 0, ini = -1, fim = -1;
  for (const x of o) {
    if (x.ini > fim) { if (fim > ini) tot += fim - ini; ini = x.ini; fim = x.fim; } else fim = Math.max(fim, x.fim);
  }
  if (fim > ini) tot += fim - ini;
  return Math.round(tot / 60000);
}

export function lerSono(txt: string): { noites: Noite[]; ignoradas: number } {
  const amostras: Amostra[] = [];
  let ignoradas = 0;
  for (const l of linhas(txt)) {
    const [a, b, v] = l.split("|");
    const ini = data(a ?? ""), fim = data(b ?? ""), f = fase(v ?? "");
    if (ini == null || fim == null || !f || fim <= ini || fim - ini > 20 * 3600e3) { ignoradas++; continue; }
    amostras.push({ ini, fim, fase: f });
  }
  amostras.sort((x, y) => x.ini - y.ini);

  // amostras com menos de 3 h de intervalo são a mesma noite
  const grupos: Amostra[][] = [];
  for (const s of amostras) {
    const g = grupos.at(-1);
    if (g && s.ini - Math.max(...g.map((x) => x.fim)) < 3 * 3600e3) g.push(s); else grupos.push([s]);
  }

  const porDia = new Map<string, Noite>();
  for (const g of grupos) {
    const fases = (f: Fase[]) => g.filter((x) => f.includes(x.fase));
    const comFases = fases(["leve", "profundo", "rem"]);
    // relógio com fases > "dormindo" (iPhone) > "na cama"
    const dormiu = comFases.length ? minutos(comFases) : fases(["dormindo"]).length ? minutos(fases(["dormindo"])) : minutos(fases(["cama"]));
    if (dormiu < 60) continue; // cochilo
    const ini = Math.min(...g.map((x) => x.ini)), fim = Math.max(...g.map((x) => x.fim));
    const n: Noite = {
      dia: diaSP(fim), horas: Math.round((dormiu / 60) * 100) / 100, deitou: new Date(ini).toISOString(), acordou: new Date(fim).toISOString(),
      leve_min: comFases.length ? minutos(fases(["leve"])) : null, profundo_min: comFases.length ? minutos(fases(["profundo"])) : null,
      rem_min: comFases.length ? minutos(fases(["rem"])) : null, acordado_min: fases(["acordado"]).length ? minutos(fases(["acordado"])) : null,
    };
    const ja = porDia.get(n.dia);
    if (!ja || ja.horas < n.horas) porDia.set(n.dia, n);
  }
  return { noites: [...porDia.values()], ignoradas };
}

/** Média por dia de valores "data|valor". Na noite (20h–11h), conta para o dia em que você acordou. */
export function lerMedidas(txt: string, opcoes: { noturno: boolean; porcentagem?: boolean }) {
  const soma = new Map<string, { t: number; n: number }>();
  for (const l of linhas(txt)) {
    const [a, v] = l.split("|");
    const t = data(a ?? "");
    let x = Number((v ?? "").replace(",", ".").replace(/[^\d.]/g, ""));
    if (t == null || !isFinite(x) || x <= 0) continue;
    if (opcoes.porcentagem && x <= 1) x *= 100;
    let dia = diaSP(t);
    if (opcoes.noturno) {
      const h = Number(new Date(t).toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" })) % 24;
      if (h >= 11 && h < 20) continue;
      if (h >= 20) dia = diaSP(t + 12 * 3600e3);
    }
    const s = soma.get(dia) ?? { t: 0, n: 0 };
    s.t += x; s.n++; soma.set(dia, s);
  }
  return new Map([...soma].map(([d, s]) => [d, Math.round((s.t / s.n) * 10) / 10]));
}
