export const brl = (v: number | null | undefined) =>
  v == null ? "—" : "R$ " + Math.round(v).toLocaleString("pt-BR");

export const brlCurto = (v: number | null | undefined) => {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1e6) return "R$ " + (v / 1e6).toFixed(2).replace(".", ",") + " mi";
  if (a >= 1e3) return "R$ " + Math.round(v / 1e3) + " mil";
  return "R$ " + Math.round(v);
};

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
// "2026-11-01" -> "nov/26"
export const mesCurto = (iso: string) => {
  const [y, m] = iso.split("-");
  return `${MESES[+m - 1]}/${y.slice(2)}`;
};
export const mesLongo = (iso: string) => {
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
};
// primeiro dia do mês corrente em ISO (yyyy-mm-01)
export const mesAtual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};
