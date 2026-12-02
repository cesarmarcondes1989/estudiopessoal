import Link from "next/link";
import Head from "@/components/Head";
import Importar from "@/components/patrimonio/Importar";
import BotaoAcao from "@/components/BotaoAcao";
import { carregarPatrimonio, type Cenario } from "@/lib/patrimonio";
import { QUEM_SAI } from "@/lib/cenarios";
import { brl } from "@/lib/fmt";
import { alternarConta, apagarCenario, apagarMeta, apagarPontos, salvarCenario, salvarConfig, salvarConta, salvarMeta, salvarPontos } from "../actions";

const Campo = ({ nome, rotulo, ...p }: { nome: string; rotulo: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <div><label className="lbl" htmlFor={nome}>{rotulo}</label><input className="in" id={nome} name={nome} {...p} /></div>
);

function FormCenario({ c }: { c?: Cenario }) {
  return (
    <form action={salvarCenario} className="grid gap-x-3 items-end sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Campo nome="nome" rotulo="Nome" placeholder="ex: Só César demitido" defaultValue={c?.nome} required />
      <div><label className="lbl">Quem sai da empresa</label>
        <select className="in" name="demitidos" defaultValue={c?.demitidos ?? "cesar"}>
          {Object.entries(QUEM_SAI).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select></div>
      <Campo nome="verbas" rotulo="Verbas: férias, 13º, saldo (R$)" inputMode="decimal" defaultValue={c ? String(c.verbas) : undefined} />
      <Campo nome="seguro" rotulo="Seguro-desemprego (R$)" inputMode="decimal" defaultValue={c ? String(c.seguro) : undefined} />
      <label className="flex items-center gap-2 mt-3 sm:col-span-2"><input type="checkbox" name="vender_fixos" defaultChecked={c?.vender_fixos} className="w-[18px] h-[18px] accent-teal" /> Vender os bens fixos (imóveis)</label>
      <button className="btn mt-3 sm:col-span-2">{c ? "Salvar cenário" : "Adicionar cenário"}</button>
    </form>
  );
}

export default async function Configurar() {
  const { config, contas, metas, cenarios, pontos } = await carregarPatrimonio();
  return (
    <>
      <Head titulo="Configurar patrimônio" sub="Contas, metas, cenários e de onde importar o histórico.">
        <Link href="/patrimonio" className="btn-g">Voltar</Link>
      </Head>

      <div className="grid gap-3.5 lg:grid-cols-2">
        <form action={salvarConfig} className="card">
          <div className="card-t">Base</div>
          <div className="grid gap-x-3 sm:grid-cols-3">
            <Campo nome="custo_mensal" rotulo="Custo de vida mensal (R$)" inputMode="decimal" defaultValue={config.custo_mensal} />
            <Campo nome="meta_valor" rotulo="Meta de patrimônio (R$)" inputMode="decimal" defaultValue={config.meta_valor} />
            <Campo nome="meta_ano" rotulo="Ano da meta" type="number" defaultValue={config.meta_ano} />
          </div>
          <Campo nome="planilha_id" rotulo="Link ou ID da planilha do Google" defaultValue={config.planilha_id ?? ""} placeholder="https://docs.google.com/spreadsheets/d/…" />
          <button className="btn mt-4">Salvar</button>
        </form>
        <div className="card">
          <div className="card-t">Importar da planilha antiga</div>
          <p>Traz as abas Ativos Líquidos, Patrimônio Fixo, Histórico Mensal, Metas, Rescisão e Pontos. A planilha precisa estar como “qualquer pessoa com o link pode ver”.</p>
          <Importar temPlanilha={!!config.planilha_id} />
        </div>
      </div>

      <div className="card mt-3.5">
        <div className="card-t">Contas e bens <small>arquivar tira do total e do fechamento</small></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr className="text-mut text-left"><th className="py-1.5 font-medium">Nome</th><th className="font-medium">Dono</th><th className="font-medium">Tipo</th><th className="text-right font-medium">Último saldo</th><th /></tr></thead>
            <tbody>{contas.map((c) => (
              <tr key={c.id} className={`border-t border-line ${c.ativa ? "" : "opacity-50"}`}>
                <td className="py-2">{c.nome}</td><td>{c.dono}</td><td>{c.tipo === "liquido" ? "líquido" : "fixo"}</td>
                <td className="text-right tabular-nums whitespace-nowrap">{brl(c.saldo)}</td>
                <td className="text-right pl-3"><BotaoAcao acao={alternarConta.bind(null, c.id, !c.ativa)}>{c.ativa ? "arquivar" : "reativar"}</BotaoAcao></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <form action={salvarConta} className="grid gap-x-3 items-end sm:grid-cols-[2fr_1fr_1fr_auto] mt-2">
          <Campo nome="nome" rotulo="Nova conta" placeholder="ex: XP Investimentos" required />
          <div><label className="lbl" htmlFor="dono">Dono</label><select className="in" id="dono" name="dono"><option>César</option><option>Ana</option><option>Casal</option></select></div>
          <div><label className="lbl" htmlFor="tipo">Tipo</label><select className="in" id="tipo" name="tipo"><option value="liquido">líquido</option><option value="fixo">fixo</option></select></div>
          <button className="btn mt-3">Adicionar</button>
        </form>
      </div>

      <div className="grid gap-3.5 mt-3.5 lg:grid-cols-2">
        <div className="card">
          <div className="card-t">Metas por ano</div>
          {metas.map((m) => (
            <div key={m.id} className="row"><b>{m.ano}</b><span>{brl(m.meta)}</span><span className="note">realizado: {brl(m.realizado)}</span>
              <span className="val"><BotaoAcao acao={apagarMeta.bind(null, m.id)} confirmar={`Apagar a meta de ${m.ano}?`}>apagar</BotaoAcao></span></div>
          ))}
          <form action={salvarMeta} className="grid gap-x-3 items-end sm:grid-cols-[1fr_2fr_2fr_auto]">
            <Campo nome="ano" rotulo="Ano" type="number" required />
            <Campo nome="meta" rotulo="Meta (R$)" inputMode="decimal" required />
            <Campo nome="realizado" rotulo="Realizado (opcional)" inputMode="decimal" />
            <button className="btn mt-3">Salvar</button>
          </form>
          <p className="note mt-2">Mesmo ano de novo substitui a meta existente.</p>
        </div>

        <div className="card">
          <div className="card-t">Cenários de saída <small>calculados com os saldos de hoje</small></div>
          <p className="note mb-2">Cada cenário soma: dinheiro líquido de hoje + FGTS de quem sai (contas fixas com “FGTS” no nome) + multa de 40% + bens fixos, se vender + verbas + seguro-desemprego. Sem desconto na venda.</p>
          {cenarios.map((c) => (
            <details key={c.id} className="row block">
              <summary className="flex items-center gap-2 cursor-pointer list-none"><b>{c.nome}</b>
                <span className="note">{QUEM_SAI[c.demitidos]}{c.vender_fixos ? " · vende os fixos" : ""}</span><span className="note ml-auto">editar ▾</span></summary>
              <FormCenario c={c} />
              <BotaoAcao acao={apagarCenario.bind(null, c.id)} confirmar={`Apagar "${c.nome}"?`}>apagar cenário</BotaoAcao>
            </details>
          ))}
          <p className="note mt-3">Novo cenário</p>
          <FormCenario />
        </div>
      </div>

      <div className="card mt-3.5 lg:max-w-[50%]">
        <div className="card-t">Milhas e pontos</div>
        {pontos.map((p) => (
          <div key={p.id} className="row"><span>{p.programa}</span><span className="val">{Math.round(p.pontos).toLocaleString("pt-BR")} pts</span>
            <BotaoAcao acao={apagarPontos.bind(null, p.id)}>apagar</BotaoAcao></div>
        ))}
        <form action={salvarPontos} className="grid gap-x-3 items-end sm:grid-cols-[2fr_1fr_auto]">
          <Campo nome="programa" rotulo="Programa" placeholder="ex: Livelo" required />
          <Campo nome="pontos" rotulo="Pontos" inputMode="numeric" />
          <button className="btn mt-3">Salvar</button>
        </form>
      </div>
    </>
  );
}
