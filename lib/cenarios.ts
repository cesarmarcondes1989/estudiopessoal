import type { Cenario, Conta } from "./patrimonio";

// Cenário de saída calculado com os saldos atuais (sem desconto na venda: o valor da conta já é o líquido).
export type Demitidos = "nenhum" | "cesar" | "ana" | "ambos";
export const QUEM_SAI: Record<Demitidos, string> = { nenhum: "Ninguém", cesar: "Só César", ana: "Só Ana", ambos: "César e Ana" };
export const MULTA_FGTS = 0.4;
export const ehFgts = (c: Pick<Conta, "nome">) => /fgts/i.test(c.nome);

function sai(dono: Conta["dono"], d: Demitidos) {
  if (d === "ambos") return true;
  return (d === "cesar" && dono === "César") || (d === "ana" && dono === "Ana");
}

export function calcularCenario(c: Cenario, contas: Conta[], liquidoHoje: number) {
  const d: Demitidos = c.demitidos ?? "nenhum";
  const fixas = contas.filter((x) => x.ativa && x.tipo === "fixo");
  const fgts = fixas.filter(ehFgts), bens = fixas.filter((x) => !ehFgts(x));
  const soma = (l: Conta[]) => l.reduce((s, x) => s + (x.saldo ?? 0), 0);
  const fgtsSai = fgts.filter((x) => sai(x.dono, d));
  const fgtsLiberado = soma(fgtsSai);
  const multa = fgtsLiberado * MULTA_FGTS;
  const venda = c.vender_fixos ? soma(bens) : 0;
  const dinheiro = liquidoHoje + fgtsLiberado + multa + venda + c.verbas + c.seguro;
  const continuam = (c.vender_fixos ? 0 : soma(bens)) + soma(fgts) - fgtsLiberado;
  return {
    linhas: [
      ["Dinheiro líquido hoje", liquidoHoje, false],
      [`FGTS liberado${fgtsSai.length ? ` (${fgtsSai.map((x) => x.dono).join(" e ")})` : ""}`, fgtsLiberado, true],
      ["Multa de 40% do FGTS", multa, true],
      ...(c.vender_fixos ? [["Venda dos bens fixos", venda, true] as const] : []),
      ["Verbas (férias, 13º, saldo)", c.verbas, true],
      ["Seguro-desemprego", c.seguro, true],
    ] as (readonly [string, number, boolean])[],
    dinheiro, continuam, total: dinheiro + continuam,
    semFgts: d !== "nenhum" && !fgts.length,
  };
}
