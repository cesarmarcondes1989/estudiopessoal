import Link from "next/link";
import Head from "@/components/Head";
import Evolucao from "@/components/patrimonio/Evolucao";
import FecharMes from "@/components/patrimonio/FecharMes";
import { SaldoConta } from "@/components/patrimonio/Contas";
import Rescisao from "@/components/patrimonio/Rescisao";
import { carregarPatrimonio, indicadores } from "@/lib/patrimonio";
import { mesesDeLiberdade, textoMeses } from "@/lib/liberdade";
import { brl, brlCurto } from "@/lib/fmt";

export default async function Patrimonio() {
  const [{ config, contas, historico, metas, cenarios, pontos }, ind] = await Promise.all([carregarPatrimonio(), indicadores()]);

  if (!contas.length && !historico.length) {
    return (
      <>
        <Head titulo="Patrimônio" sub="Comece trazendo o que já está na sua planilha, ou cadastre as contas do zero." />
        <div className="card max-w-xl">
          <div className="card-t">Primeiros passos</div>
          <p>1. Em <b>Configurar</b>, cole o link da planilha Patrimonio_Organizado e clique em <b>Importar</b>. Contas, histórico mensal, metas, cenários de rescisão e milhas vêm juntos.</p>
          <p className="mt-2">2. Daí em diante, todo mês você só clica em <b>Fechar o mês</b> e digita os saldos novos.</p>
          <Link href="/patrimonio/configurar" className="btn inline-block mt-4">Configurar</Link>
        </div>
      </>
    );
  }

  const ult = historico.at(-1), ant = historico.at(-2);
  const L = ult?.liquido ?? contas.filter((c) => c.ativa && c.tipo === "liquido").reduce((s, c) => s + (c.saldo ?? 0), 0);
  const F = ult?.fixo ?? contas.filter((c) => c.ativa && c.tipo === "fixo").reduce((s, c) => s + (c.saldo ?? 0), 0);
  const T = L + F, delta = ant ? T - (ant.liquido + ant.fixo) : null;
  const liber = mesesDeLiberdade(L, config.custo_mensal, ind.selic);
  const anos = (m: number) => (m >= 24 ? ` (${(m / 12).toFixed(1).replace(".", ",")} anos)` : "");
  const n = historico.length, base = Math.max(0, n - 13);
  const ritmo = n >= 2 ? (historico[n - 1].liquido + historico[n - 1].fixo - historico[base].liquido - historico[base].fixo) / Math.max(1, n - 1 - base) : 0;
  const falta = config.meta_valor - T;
  const mesesAteMeta = ritmo > 0 && falta > 0 ? Math.ceil(falta / ritmo) : null;

  const porDono = (["César", "Ana", "Casal"] as const).map((d) => [d, contas.filter((c) => c.ativa && c.dono === d).reduce((s, c) => s + (c.saldo ?? 0), 0)] as const);
  const totDono = porDono.reduce((s, [, v]) => s + v, 0) || 1;
  const cores: Record<string, string> = { César: "#3b4fd8", Ana: "#e8452c", Casal: "#4fc1c6" };

  const titulo = falta > 0 ? `Você está a ${brlCurto(falta)} da meta de ${config.meta_ano}` : `Meta de ${config.meta_ano} batida`;
  const sub = [
    mesesAteMeta && `No ritmo dos últimos 12 meses (${brlCurto(ritmo)} por mês), a meta chega em ${mesesAteMeta} meses.`,
    liber.meses === null ? `Rendendo a Selic, seu dinheiro líquido paga o custo de vida para sempre.`
      : liber.meses !== undefined && `Rendendo a Selic, seu dinheiro líquido paga ${liber.meses} meses do custo de vida${anos(liber.meses)}.`,
  ].filter(Boolean).join(" ");

  return (
    <>
      <Head titulo={titulo} sub={sub}>
        <div className="flex gap-2 flex-wrap">
          <Link href="/patrimonio/configurar" className="btn-g">Configurar</Link>
        </div>
      </Head>
      <FecharMes contas={contas} liquidoAnterior={L} dolar={ind.dolar} />

      <div className="grid gap-3.5 mb-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))] mt-3.5">
        <div className="card"><p className="note text-[13px]">Patrimônio total</p><div className="num text-[28px]">{brlCurto(T)}</div>
          {delta != null && <p className={`text-[13px] ${delta >= 0 ? "up" : "dn"}`}>{delta >= 0 ? "+" : ""}{brlCurto(delta)} no mês</p>}</div>
        <div className="card"><p className="note text-[13px]">Líquido</p><div className="num text-[28px]">{brlCurto(L)}</div><p className="note text-[13px]">{T ? Math.round((L / T) * 100) : 0}% do total</p></div>
        <div className="card"><p className="note text-[13px]">Fixo</p><div className="num text-[28px]">{brlCurto(F)}</div><p className="note text-[13px]">imóveis e FGTS</p></div>
        <div className="card" style={{ borderColor: "var(--color-yel)" }}><p className="note text-[13px]">Meses de liberdade</p><div className="num text-[28px] text-yel">{textoMeses(liber.meses)}</div>
          <p className="note text-[13px]">a {brl(config.custo_mensal)} por mês, rendendo a Selic{ind.selic != null ? ` (${ind.selic.toFixed(2).replace(".", ",")}% − IR)` : ""}{liber.parado != null && liber.meses !== liber.parado ? ` · parado: ${liber.parado}` : ""}</p></div>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-[1.6fr_1fr]">
        <div className="card"><div className="card-t">Evolução e previsão <small>linha amarela: meta {config.meta_ano}</small></div>
          <Evolucao historico={historico} meta={config.meta_valor} metaAno={config.meta_ano} /></div>
        <div className="grid gap-3.5 content-start">
          <div className="card"><div className="card-t">De quem é</div>
            {porDono.filter(([, v]) => v).map(([d, v]) => (
              <div key={d} className="row block"><div className="flex"><span>{d}</span><span className="val">{brlCurto(v)}</span></div>
                <div className="bar"><i style={{ width: `${(v / totDono) * 100}%`, background: cores[d] }} /></div></div>
            ))}
          </div>
          <div className="card"><div className="card-t">Indicadores <small>atualizados sozinhos</small></div>
            <div className="row"><span>SELIC (meta)</span><span className="val">{ind.selic != null ? ind.selic.toFixed(2).replace(".", ",") + "%" : "—"}</span></div>
            <div className="row"><span>Dólar</span><span className="val">{ind.dolar ? "R$ " + ind.dolar.toFixed(2).replace(".", ",") : "—"}</span></div>
            <div className="row"><span>Euro</span><span className="val">{ind.euro ? "R$ " + ind.euro.toFixed(2).replace(".", ",") : "—"}</span></div>
            {pontos.map((p) => <div key={p.id} className="row"><span>{p.programa}</span><span className="val">{Math.round(p.pontos).toLocaleString("pt-BR")} pts</span></div>)}
          </div>
        </div>
      </div>

      <div className="grid gap-3.5 mt-3.5 lg:grid-cols-[1.6fr_1fr]">
        <div className="card"><div className="card-t">Onde está o dinheiro <small>{contas.filter((c) => c.ativa).length} contas e bens</small></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead><tr className="text-mut text-left"><th className="py-1.5 font-medium">Conta</th><th className="font-medium px-2">Dono</th><th className="font-medium px-2">Tipo</th><th className="text-right font-medium">Valor</th></tr></thead>
              <tbody>{contas.filter((c) => c.ativa).map((c) => (
                <tr key={c.id} className="border-t border-line"><td className="py-2 pr-2">{c.nome}</td><td className="px-2">{c.dono}</td><td className="px-2"><span className="tag">{c.tipo === "liquido" ? "líquido" : "fixo"}</span></td>
                  <td className="text-right whitespace-nowrap tabular-nums"><SaldoConta c={c} /></td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
        <div className="grid gap-3.5 content-start">
          <div className="card"><div className="card-t">Metas por ano <small>realizado / meta</small></div>
            {metas.length ? metas.map((m) => {
              const atual = m.realizado ?? (m.ano === new Date().getFullYear() || m.ano === config.meta_ano ? T : null);
              return (
                <div key={m.id} className="row block"><div className="flex gap-2"><b>{m.ano}</b>
                  <span className="val">{atual != null && <span className={atual >= m.meta ? "up" : m.realizado != null ? "dn" : ""}>{brlCurto(atual)} / </span>}{brlCurto(m.meta)}</span></div>
                  <div className="bar"><i style={{ width: `${Math.min(100, ((atual ?? 0) / m.meta) * 100)}%`, background: m.realizado == null ? "var(--color-yel)" : m.realizado >= m.meta ? "var(--color-grn)" : "var(--color-red)" }} /></div></div>
              );
            }) : <p className="note">Cadastre em Configurar.</p>}
          </div>
          <div className="card"><div className="card-t">E se eu sair da empresa?</div><Rescisao cenarios={cenarios} contas={contas} custo={config.custo_mensal} liquido={L} total={T} selic={ind.selic} /></div>
        </div>
      </div>
    </>
  );
}
