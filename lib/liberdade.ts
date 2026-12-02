// Meses de liberdade: por quantos meses o dinheiro líquido paga o custo de vida.
// O saldo rende a Selic (descontado IR de 15%, o de aplicações acima de 2 anos) e todo mês sai o custo.
// Fórmula de saque fixo: n = -ln(1 - r·P/C) / ln(1 + r). Se o rendimento cobre o custo, dura para sempre (null).
export const IR_RENDA_FIXA = 0.15;
export function mesesDeLiberdade(patrimonio: number, custo: number, selicAnual: number | null) {
  if (custo <= 0) return { meses: undefined as number | null | undefined, parado: null as number | null, taxaMes: 0 };
  const parado = Math.floor(patrimonio / custo);
  if (selicAnual == null || selicAnual <= 0 || patrimonio <= 0) return { meses: parado as number | null, parado, taxaMes: 0 };
  const r = Math.pow(1 + (selicAnual / 100) * (1 - IR_RENDA_FIXA), 1 / 12) - 1;
  if (r * patrimonio >= custo) return { meses: null, parado, taxaMes: r };
  return { meses: Math.floor(-Math.log(1 - (r * patrimonio) / custo) / Math.log(1 + r)), parado, taxaMes: r };
}
export const textoMeses = (m: number | null | undefined) => (m === undefined ? "—" : m === null ? "∞" : String(m));
