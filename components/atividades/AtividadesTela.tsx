"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { compartilharComAgente, desconectarStrava, planoParaTarefas, recalcularZonas, sincronizarAgora } from "@/app/(studio)/atividades/actions";
import type { Treino, Zona } from "@/lib/atividades/calc";

type Atv = { id: number; nome: string; tipo: string; inicio: string; distancia_m: number; tempo_mov_s: number; elevacao_m: number; vel_media: number | null; fc_media: number | null; fc_max: number | null; potencia_norm: number | null; trimp: number | null; zonas_s: number[] | null };
type Semana = { inicio: string; km: number; horas: number; elevacao: number; treinos: number };
type Forma = { condicionamento: number; fadiga: number; equilibrio: number; estado: { rotulo: string; dica: string; cor: string }; serie: { dia: string; ctl: number; atl: number; tsb: number }[] };
type Rec = { tipo: string; inicio: string; distancia_m: number; tempo_mov_s: number; elevacao_m: number } | null;

const COR_Z = ["#9aa5cf", "#4fc1c6", "#5fd39a", "#f39c4a", "#e8452c"];
const km = (m: number) => (m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const hms = (s: number) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`; };
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
const AVISOS: Record<string, string> = { ok: "Strava conectado. A importação do histórico continua aos poucos.", recusado: "Você não autorizou no Strava.", sem_permissao: "Marque a permissão de ver as atividades no Strava e tente de novo.", erro: "Não deu para conectar ao Strava. Tente de novo." };

export default function AtividadesTela(p: {
  configurado: boolean; conexao: { nome: string | null; foto: string | null; ultima_sync: string | null; importou_tudo: boolean; erro: string | null; compartilhar_agente?: boolean | null } | null; aviso: string | null;
  fcMax: number; fcMaxDoPerfil: boolean; zonas: Zona[]; semanas: Semana[]; forma: Forma; zonas28: number[];
  recordes: { distancia: Rec; subida: Rec; tempo: Rec; kmAno: number; pedaisAno: number; total: number }; recentes: Atv[]; plano: Treino[]; criseRecente: boolean;
}) {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(p.aviso ? AVISOS[p.aviso] ?? null : null);
  const tentou = useRef(false);
  const sincronizar = () => start(async () => {
    try {
      const r = await sincronizarAgora();
      setMsg(!r.ok ? `Não deu para sincronizar: ${r.erro}` : r.novas || r.zonasFeitas ? `${r.novas} atividade(s) atualizada(s), zonas de ${r.zonasFeitas}.` : "Tudo em dia.");
    } catch { setMsg("Não deu para sincronizar agora. Tente de novo em instantes."); }
    router.refresh();
  });
  // sincroniza sozinho ao abrir, se faz mais de 1 hora (ou se o histórico ainda está chegando)
  useEffect(() => {
    if (tentou.current || !p.conexao) return;
    tentou.current = true;
    const velho = !p.conexao.ultima_sync || Date.now() - new Date(p.conexao.ultima_sync).getTime() > 3600e3;
    if (velho || !p.conexao.importou_tudo) sincronizar();
  });

  if (!p.conexao) return (
    <div className="card max-w-xl">
      <div className="card-t">Conectar o Strava</div>
      {msg && <p className="note dn mb-2">{msg}</p>}
      {p.configurado ? (<>
        <p>Você autoriza uma vez e o Studio traz todo o histórico e os pedais novos: distância, subida, FC e potência.</p>
        {/* rota de API que redireciona para o Strava: precisa ser <a>, não <Link> */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/api/atividades/strava/conectar" className="inline-block mt-4 rounded-[10px] px-5 py-3 font-bold text-white" style={{ background: "#FC5200" }}>Conectar com o Strava</a>
        <p className="note mt-3">Pedimos só leitura das atividades. Desconectar apaga daqui tudo o que veio do Strava.</p>
      </>) : <p>Falta colocar <b>STRAVA_CLIENT_ID</b> e <b>STRAVA_CLIENT_SECRET</b> na Vercel e fazer um novo deploy.</p>}
    </div>
  );

  const semana = p.semanas.at(-1)!, maxH = Math.max(1, ...p.semanas.map((s) => s.horas));
  const z28tot = p.zonas28.reduce((s, x) => s + x, 0);
  const facil = z28tot ? (p.zonas28[0] + p.zonas28[1]) / z28tot : 0;

  return (
    <div className="grid gap-3.5">
      <div className="flex items-center gap-3 flex-wrap">
        {p.conexao.foto && // eslint-disable-next-line @next/next/no-img-element
          <img src={p.conexao.foto} alt="" className="w-9 h-9 rounded-full" />}
        <span className="note">Strava · {p.conexao.nome ?? "conectado"}{p.conexao.ultima_sync ? ` · atualizado ${new Date(p.conexao.ultima_sync).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}` : ""}{!p.conexao.importou_tudo ? " · trazendo o histórico…" : ""}</span>
        <div className="ml-auto flex gap-2">
          <button className="btn-g !min-h-[36px] !py-1 text-sm" disabled={pend} onClick={sincronizar}>{pend ? "Sincronizando…" : "Sincronizar"}</button>
          <button className="note hover:text-ink" disabled={pend} onClick={() => { if (confirm("Desconectar o Strava? As atividades que vieram de lá serão apagadas daqui.")) start(async () => { await desconectarStrava(); router.refresh(); }); }}>desconectar</button>
        </div>
      </div>
      {(msg || p.conexao.erro) && <p className={`note ${p.conexao.erro && !msg ? "dn" : ""}`}>{msg ?? p.conexao.erro}</p>}

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        <div className="card"><p className="note text-[13px]">Esta semana</p><div className="num text-[28px]">{km(semana.km * 1000)} km</div><p className="note text-[13px]">{hms(semana.horas * 3600)} · {Math.round(semana.elevacao)} m de subida · {semana.treinos} treino{semana.treinos === 1 ? "" : "s"}</p></div>
        <div className="card" style={{ borderColor: "var(--color-yel)" }}><p className="note text-[13px]">Forma hoje</p><div className={`num text-[20px] sm:text-[24px] leading-tight !whitespace-normal ${p.forma.estado.cor}`}>{p.forma.estado.rotulo}</div><p className="note text-[13px]">{p.forma.estado.dica}</p></div>
        <div className="card"><p className="note text-[13px]">Condicionamento · fadiga</p><div className="num text-[28px]">{Math.round(p.forma.condicionamento)} · {Math.round(p.forma.fadiga)}</div><p className="note text-[13px]">equilíbrio {p.forma.equilibrio > 0 ? "+" : ""}{Math.round(p.forma.equilibrio)} (42 e 7 dias de carga)</p></div>
        <div className="card"><p className="note text-[13px]">Pedais em {new Date().getFullYear()}</p><div className="num text-[28px]">{km(p.recordes.kmAno * 1000)} km</div><p className="note text-[13px]">{p.recordes.pedaisAno} pedais · {p.recordes.total} atividades no total</p></div>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-[1.4fr_1fr] items-start">
        <div className="grid gap-3.5">
          <div className="card">
            <div className="card-t">Horas por semana <small>últimas 12</small></div>
            <div className="flex items-end gap-1.5 h-36">
              {p.semanas.map((s, i) => (
                <div key={s.inicio} className="flex-1 flex flex-col items-center justify-end h-full" title={`${dataBR(s.inicio + "T12:00:00")}: ${hms(s.horas * 3600)}, ${km(s.km * 1000)} km`}>
                  <span className="text-[10px] text-mut mb-0.5">{s.horas >= 0.5 ? s.horas.toFixed(0) : ""}</span>
                  <div className="w-full rounded-t-[4px]" style={{ height: `${(s.horas / maxH) * 100}%`, minHeight: s.horas ? 3 : 0, background: i === p.semanas.length - 1 ? "var(--color-yel)" : "var(--color-teal)" }} />
                </div>
              ))}
            </div>
            <div className="flex justify-between note mt-1"><span>{dataBR(p.semanas[0].inicio + "T12:00:00")}</span><span>esta semana</span></div>
          </div>

          <div className="card">
            <div className="card-t">Plano da semana <small>polarizado: ~80% leve, 20% forte</small></div>
            {p.criseRecente && <p className="note dn mb-2">Teve crise de asma nos últimos 3 dias: o plano tirou a intensidade. Siga a orientação do seu médico sobre exercício e remédio.</p>}
            {p.plano.map((t) => (
              <div key={t.dia} className="row !items-start">
                <span className="w-16 font-semibold text-sm pt-0.5">{t.dia}</span>
                <span className="w-2.5 h-2.5 rounded-full mt-1.5" style={{ background: t.zona ? COR_Z[t.zona - 1] : "transparent", border: t.zona ? 0 : "1px solid var(--color-line)" }} aria-hidden />
                <span className="flex-1 min-w-[180px]"><b>{t.titulo}</b>{t.minutos ? <span className="note"> · {t.minutos} min</span> : null}<span className="block note">{t.detalhe}</span></span>
              </div>
            ))}
            <button className="btn mt-3" disabled={pend} onClick={() => start(async () => { try { const n = await planoParaTarefas(p.plano); setMsg(`${n} treinos viraram tarefas, com a data de cada um.`); } catch { setMsg("Não deu para criar as tarefas."); } })}>Criar tarefas com o plano</button>
            <p className="note mt-2">Volume baseado nas suas últimas 4 semanas, ajustado pela forma, por crise de asma recente e pelo frio do dia.</p>
          </div>

          <div className="card">
            <div className="card-t">Últimas atividades</div>
            {!p.recentes.length && <p className="note">Nenhuma atividade ainda. Se acabou de conectar, toque em Sincronizar.</p>}
            {p.recentes.map((a) => {
              const zt = a.zonas_s?.reduce((s, x) => s + x, 0) ?? 0;
              return (
                <div key={a.id} className="row !items-start">
                  <span className="w-14 note pt-0.5">{dataBR(a.inicio)}</span>
                  <span className="flex-1 min-w-[180px]">
                    <b className="block truncate">{a.nome}</b>
                    <span className="note">{km(a.distancia_m)} km · {hms(a.tempo_mov_s)} · {Math.round(a.elevacao_m)} m{a.fc_media ? ` · FC ${Math.round(a.fc_media)}` : ""}{a.potencia_norm ? ` · ${Math.round(Number(a.potencia_norm))} W` : ""}{a.trimp ? ` · carga ${Math.round(a.trimp)}` : ""}</span>
                    {zt > 0 && <span className="flex h-1.5 rounded-full overflow-hidden mt-1.5 max-w-[260px]">{a.zonas_s!.map((s, i) => <span key={i} style={{ width: `${(s / zt) * 100}%`, background: COR_Z[i] }} />)}</span>}
                  </span>
                  <a href={`https://www.strava.com/activities/${a.id}`} target="_blank" rel="noopener" className="note font-semibold" style={{ color: "#FC5200" }}>Ver no Strava</a>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3.5">
          <div className="card">
            <div className="card-t">Tempo por zona <small>últimos 28 dias</small></div>
            {z28tot ? (<>
              <div className="flex h-4 rounded-full overflow-hidden mb-3">{p.zonas28.map((s, i) => <span key={i} style={{ width: `${(s / z28tot) * 100}%`, background: COR_Z[i] }} title={`Z${i + 1}: ${hms(s)}`} />)}</div>
              {p.zonas28.map((s, i) => <div key={i} className="flex items-center gap-2 text-sm py-0.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: COR_Z[i] }} /><span className="flex-1">Z{i + 1} {p.zonas[i].nome}</span><span className="tabular-nums">{hms(s)}</span><span className="note w-10 text-right">{Math.round((s / z28tot) * 100)}%</span></div>)}
              <p className="note mt-2">{facil >= 0.75 ? "Boa distribuição: a maior parte em Z1–Z2." : `Só ${Math.round(facil * 100)}% em Z1–Z2. Para evoluir, a maioria do tempo deve ser leve (perto de 80%).`}</p>
            </>) : <p className="note">As zonas aparecem conforme as atividades com cinta são processadas.</p>}
          </div>

          <div className="card">
            <div className="card-t">Suas zonas <small>FC máx {p.fcMax}</small></div>
            {p.zonas.map((z) => <div key={z.n} className="flex items-center gap-2 text-sm py-1"><span className="w-2.5 h-2.5 rounded-full" style={{ background: COR_Z[z.n - 1] }} /><b className="w-24">Z{z.n} {z.nome}</b><span className="tabular-nums w-20">{z.de}–{z.ate}</span><span className="note flex-1">{z.para}</span></div>)}
            <p className="note mt-2">{p.fcMaxDoPerfil ? "FC máxima do seu perfil na Saúde." : "Usando 177 bpm (seu teste ergométrico). Ajuste em Saúde → Meu perfil."}</p>
            <button className="note mt-1 hover:text-ink" disabled={pend} onClick={() => start(async () => { await recalcularZonas(); setMsg("Carga refeita; as zonas serão recalculadas aos poucos."); router.refresh(); })}>mudei a FC máxima: recalcular</button>
          </div>

          <div className="card">
            <div className="card-t">Recordes no pedal</div>
            {([["Mais longe", p.recordes.distancia, (r: NonNullable<Rec>) => `${km(r.distancia_m)} km`], ["Mais subida", p.recordes.subida, (r: NonNullable<Rec>) => `${Math.round(r.elevacao_m)} m`], ["Mais tempo", p.recordes.tempo, (r: NonNullable<Rec>) => hms(r.tempo_mov_s)]] as const).map(([rot, r, f]) => (
              <div key={rot} className="row"><span className="flex-1">{rot}</span>{r ? <><b>{f(r)}</b><span className="note">{dataBR(r.inicio)}</span></> : <span className="note">—</span>}</div>
            ))}
          </div>
          <label className="card !p-3 flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" className="w-[18px] h-[18px] mt-0.5 accent-teal" checked={p.conexao.compartilhar_agente !== false} disabled={pend}
              onChange={(e) => { const v = e.target.checked; start(async () => { await compartilharComAgente(v); router.refresh(); }); }} />
            <span><b className="text-sm">O Agente pode ler os treinos</b><span className="block note">Ele cruza com Saúde, tarefas e agenda. As regras da API do Strava restringem o uso dos dados com IA; se isso virar problema, desligue aqui.</span></span>
          </label>
          <p className="note">Dados do Strava. Compatível com Strava.</p>
        </div>
      </div>
    </div>
  );
}
