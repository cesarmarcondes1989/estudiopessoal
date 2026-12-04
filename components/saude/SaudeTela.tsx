"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { apagarRegistro, definirLocal, registrarRefeicao, registrarRemedio, registrarSintoma, salvarPerfilSaude } from "@/app/(studio)/saude/actions";
import { alternarIaPasta, garantirPastas } from "@/app/(studio)/drive/actions";
import { miniatura, put } from "@/components/drive/enviar";
import SonoCard from "./SonoCard";
import { nomeCategoria, SINTOMAS, type Ambiente, type Refeicao, type Remedio, type Sintoma, type Sono } from "@/lib/saude/comum";
import type { Suspeito } from "@/lib/saude/cruzamento";

type Config = { cidade: string | null; temLocal: boolean; remedios: { nome: string; dose?: string }[]; fc_max: number | null; fc_repouso: number | null };
type Cruzamento = { alimentos: Suspeito[]; ambiente: Suspeito[]; refeicoes: number; crises: number; dias: number; treinos?: number };

const diaSP = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const horaBR = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const diaBR = (dia: string) => { const s = new Date(dia + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "short" }); return s.charAt(0).toUpperCase() + s.slice(1); };
const agoraLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const paraISO = (local: string) => new Date(local).toISOString();
const CORES = ["", "#5fd39a", "#c8e25e", "#f7e463", "#f39c4a", "#e8452c"];

// Foto do prato: vai para o Drive, pasta Saúde/Refeições (sem a IA do Drive, a leitura é a da Saúde).
async function subirFoto(f: File): Promise<string> {
  const mapa = await garantirPastas(["Saúde", "Saúde/Refeições"], null);
  const pasta = mapa["Saúde/Refeições"]!;
  await alternarIaPasta(pasta, false);
  const mini = await miniatura(f);
  const r = await fetch("/api/drive/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nome: f.name || "refeicao.jpg", mime: f.type || "image/jpeg", tamanho: f.size, pasta_id: pasta, com_mini: !!mini }) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.erro);
  await put(d.url, f, f.type, () => {});
  if (mini && d.url_mini) await put(d.url_mini, mini.blob, "image/jpeg", () => {});
  const c = await fetch("/api/drive/concluir", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: d.id, largura: mini?.largura ?? null, altura: mini?.altura ?? null }) });
  if (!c.ok) throw new Error("a foto não terminou de subir");
  return d.id;
}

export default function SaudeTela({ config, refeicoes, sintomas, remedios, ambiente, sono, crises, fotos, suspeitos, podeFoto }: {
  config: Config; refeicoes: Refeicao[]; sintomas: Sintoma[]; remedios: Remedio[]; ambiente: Ambiente[]; sono: Sono[]; crises: string[];
  fotos: Record<string, string>; suspeitos: Cruzamento; podeFoto: boolean;
}) {
  const router = useRouter();
  const [painel, setPainel] = useState<"refeicao" | "sintoma" | "remedio" | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pend, start] = useTransition();
  const agir = (f: () => Promise<unknown>, ok: string) => start(async () => {
    setMsg(null);
    try { await f(); setMsg(ok); setPainel(null); router.refresh(); } catch (e) { setMsg((e as Error).message || "Não deu certo."); }
  });

  // linha do tempo: últimos 7 dias, do mais recente
  const itens = [
    ...refeicoes.map((r) => ({ t: r.quando, k: "r" as const, r })),
    ...sintomas.map((s) => ({ t: s.quando, k: "s" as const, s })),
    ...remedios.map((m) => ({ t: m.quando, k: "m" as const, m })),
  ].sort((a, b) => b.t.localeCompare(a.t));
  const dias = [...new Set(itens.map((i) => diaSP(i.t)))];
  const ambDia = new Map(ambiente.map((a) => [a.dia, a]));
  const sonoDia = new Map(sono.map((s) => [s.dia, s]));
  const hoje = ambiente[0];

  return (
    <div className="grid gap-3.5 lg:grid-cols-[1.5fr_1fr] items-start">
      <div className="grid gap-3.5">
        <div className="grid grid-cols-3 gap-2.5">
          <button className={`card !p-3 text-center hover:border-teal ${painel === "refeicao" ? "!border-teal" : ""}`} onClick={() => setPainel(painel === "refeicao" ? null : "refeicao")}><div className="text-2xl" aria-hidden>🍽</div><b className="text-sm">Comi</b></button>
          <button className={`card !p-3 text-center hover:border-red ${painel === "sintoma" ? "!border-red" : ""}`} style={{ borderColor: painel === "sintoma" ? "var(--color-red)" : undefined }} onClick={() => setPainel(painel === "sintoma" ? null : "sintoma")}><div className="text-2xl" aria-hidden>😮‍💨</div><b className="text-sm">Tive crise</b></button>
          <button className={`card !p-3 text-center hover:border-teal ${painel === "remedio" ? "!border-teal" : ""}`} onClick={() => setPainel(painel === "remedio" ? null : "remedio")}><div className="text-2xl" aria-hidden>💊</div><b className="text-sm">Remédio</b></button>
        </div>

        {painel === "refeicao" && <FormRefeicao podeFoto={podeFoto} pend={pend} enviar={(dados) => agir(() => registrarRefeicao(dados), "Refeição registrada.")} />}
        {painel === "sintoma" && <FormSintoma pend={pend} enviar={(dados) => agir(() => registrarSintoma(dados), "Registrado. Melhoras!")} />}
        {painel === "remedio" && <FormRemedio meus={config.remedios} pend={pend} enviar={(dados) => agir(() => registrarRemedio(dados), "Remédio registrado.")} />}
        {msg && <p className={`note ${/registrad|Melhoras/.test(msg) ? "up" : "dn"}`}>{msg}</p>}

        <SonoCard noites={sono.map((z) => ({ ...z, horas: z.horas == null ? null : Number(z.horas) }))} crises={crises} />

        <div className="card">
          <div className="card-t">Últimos 7 dias</div>
          {!dias.length && <p className="note">Nada registrado ainda. Comece pela próxima refeição: foto ou uma frase bastam.</p>}
          {dias.map((dia) => {
            const a = ambDia.get(dia), z = sonoDia.get(dia);
            return (
              <div key={dia} className="mb-3">
                <div className="flex items-center gap-2 flex-wrap mt-2 mb-1">
                  <b className="text-sm">{diaBR(dia)}</b>
                  {a && <span className="tag">{a.temp_min != null ? `${Math.round(a.temp_min)}–${Math.round(a.temp_max ?? 0)} °C` : ""}{a.umidade != null ? ` · ${Math.round(a.umidade)}% umid.` : ""}{a.pm25 != null ? ` · PM2,5 ${Math.round(a.pm25)}` : ""}</span>}
                  {z?.horas != null && <span className="tag">😴 {Number(z.horas).toFixed(1).replace(".", ",")} h</span>}
                </div>
                {itens.filter((i) => diaSP(i.t) === dia).map((i) => (
                  <div key={i.k + (i.k === "r" ? i.r.id : i.k === "s" ? i.s.id : i.m.id)} className="row group !items-start">
                    <span className="note w-11 pt-0.5">{horaBR(i.t)}</span>
                    {i.k === "r" && (<>
                      {i.r.arquivo_id && fotos[i.r.arquivo_id]
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={fotos[i.r.arquivo_id]} alt="" className="w-11 h-11 rounded-lg object-cover" />
                        : <span className="text-lg" aria-hidden>🍽</span>}
                      <span className="flex-1 min-w-[160px]">{i.r.descricao}
                        {i.r.categorias.length > 0 && <span className="flex gap-1 flex-wrap mt-1">{i.r.categorias.map((c) => <span key={c} className="tag">{nomeCategoria(c)}</span>)}</span>}</span>
                    </>)}
                    {i.k === "s" && (<>
                      <span className="w-3 h-3 rounded-full mt-1.5" style={{ background: CORES[i.s.intensidade] }} aria-hidden />
                      <span className="flex-1 min-w-[160px]"><b>{SINTOMAS[i.s.tipo] ?? i.s.tipo}</b> · intensidade {i.s.intensidade}{i.s.usou_remedio ? " · usou remédio" : ""}{i.s.notas && <span className="block note">{i.s.notas}</span>}</span>
                    </>)}
                    {i.k === "m" && (<><span className="text-lg" aria-hidden>💊</span><span className="flex-1">{i.m.nome}{i.m.dose ? ` · ${i.m.dose}` : ""}</span></>)}
                    <button className="note opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Apagar registro" disabled={pend}
                      onClick={() => { if (confirm("Apagar este registro?")) agir(() => apagarRegistro(i.k === "r" ? "refeicoes" : i.k === "s" ? "sintomas" : "remedios", i.k === "r" ? i.r.id : i.k === "s" ? i.s.id : i.m.id), "Apagado."); }}>✕</button>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3.5">
        <div className="card" style={{ borderColor: "var(--color-yel)" }}>
          <div className="card-t">Suspeitos <small>{suspeitos.refeicoes} refeições · {suspeitos.crises} crises</small></div>
          {suspeitos.alimentos.length + suspeitos.ambiente.length === 0 ? (
            <p className="note">{suspeitos.crises < 3 || suspeitos.refeicoes < 30
              ? "Ainda é cedo. Com umas 3 a 4 semanas de registros (refeições e crises), aparecem aqui os alimentos e condições do ar que mais vêm antes das crises."
              : "Nada se destaca até agora: nenhum alimento ou condição do ar aparece antes das crises mais do que o normal."}</p>
          ) : (
            <>
              {[...suspeitos.alimentos, ...suspeitos.ambiente].slice(0, 8).map((s) => (
                <div key={s.chave} className="row">
                  <span className="flex-1"><b>{s.nome}</b><span className="block note">crise em {s.comSintoma} de {s.vezes} vezes ({Math.round(s.taxa * 100)}% contra {Math.round(s.base * 100)}% normal)</span></span>
                  <span className={`tag ${s.confianca === "alta" ? "dn" : ""}`}>{s.vezesMais.toFixed(1).replace(".", ",")}× · {s.confianca}</span>
                </div>
              ))}
              <p className="note mt-2">Crise de 1 h a 24 h depois de comer, no mesmo dia do clima, ou até 12 h depois do treino (Atividades). É uma pista para levar ao médico, não um diagnóstico.</p>
            </>
          )}
        </div>

        <div className="card">
          <div className="card-t">Ar e clima {config.cidade && <small>{config.cidade}</small>}</div>
          {hoje ? (
            <div className="grid grid-cols-3 gap-2 text-center mb-2">
              <div><div className="note">Temperatura</div><b>{hoje.temp_min != null ? `${Math.round(hoje.temp_min)}–${Math.round(hoje.temp_max ?? 0)} °C` : "—"}</b></div>
              <div><div className="note">Umidade</div><b>{hoje.umidade != null ? `${Math.round(hoje.umidade)}%` : "—"}</b></div>
              <div><div className="note">PM2,5</div><b className={hoje.pm25 != null && hoje.pm25 > 25 ? "dn" : ""}>{hoje.pm25 != null ? Math.round(hoje.pm25) : "—"}</b></div>
            </div>
          ) : <p className="note mb-2">Diga onde você está para o Studio guardar o clima e a qualidade do ar de cada dia.</p>}
          <FormLocal pend={pend} definir={(d) => agir(() => definirLocal(d), "Local atualizado.")} />
        </div>

        <Perfil config={config} pend={pend} salvar={(d) => agir(() => salvarPerfilSaude(d), "Salvo.")} />
      </div>
    </div>
  );
}

function FormRefeicao({ podeFoto, pend, enviar }: { podeFoto: boolean; pend: boolean; enviar: (d: { texto?: string; arquivo_id?: string; quando: string }) => void }) {
  const [texto, setTexto] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [quando, setQuando] = useState(agoraLocal);
  const [subindo, setSubindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const inFoto = useRef<HTMLInputElement>(null);
  async function salvar() {
    setErro(null);
    let arquivo_id: string | undefined;
    if (foto) { setSubindo(true); try { arquivo_id = await subirFoto(foto); } catch (e) { setErro("A foto não subiu: " + (e as Error).message); setSubindo(false); return; } setSubindo(false); }
    enviar({ texto: texto.trim() || undefined, arquivo_id, quando: paraISO(quando) });
  }
  return (
    <div className="card" style={{ borderColor: "var(--color-teal)" }}>
      <div className="card-t">O que você comeu?</div>
      <textarea className="in min-h-[70px] mb-2" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} placeholder="ex: pão na chapa com manteiga e café com leite" />
      <div className="flex gap-2 flex-wrap items-center mb-2">
        {podeFoto && <button className="btn-g" type="button" onClick={() => inFoto.current?.click()}>{foto ? "📷 Foto escolhida" : "📷 Foto do prato"}</button>}
        <input ref={inFoto} type="file" accept="image/*" capture="environment" hidden onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />
        <input type="datetime-local" className="in !w-auto" value={quando} onChange={(e) => setQuando(e.target.value)} aria-label="Quando" />
      </div>
      <button className="btn" disabled={pend || subindo || (!texto.trim() && !foto)} onClick={salvar}>{subindo ? "Subindo a foto…" : pend ? "A IA está lendo…" : "Registrar"}</button>
      {erro && <p className="note dn mt-2">{erro}</p>}
      <p className="note mt-2">A IA separa os alimentos e marca o que costuma importar na asma (laticínio, glúten, sulfitos, fritura…).</p>
    </div>
  );
}

function FormSintoma({ pend, enviar }: { pend: boolean; enviar: (d: { tipo: string; intensidade: number; usou_remedio: boolean; notas?: string; quando: string }) => void }) {
  const [tipo, setTipo] = useState("asma");
  const [int, setInt] = useState(3);
  const [rem, setRem] = useState(false);
  const [notas, setNotas] = useState("");
  const [quando, setQuando] = useState(agoraLocal);
  return (
    <div className="card" style={{ borderColor: "var(--color-red)" }}>
      <div className="card-t">Como foi?</div>
      <div className="flex gap-1.5 flex-wrap mb-3">{Object.entries(SINTOMAS).map(([k, v]) => <button key={k} className={`chip ${tipo === k ? "chip-on" : ""}`} onClick={() => setTipo(k)}>{v}</button>)}</div>
      <p className="note mb-1">Intensidade</p>
      <div className="flex gap-1.5 mb-3">{[1, 2, 3, 4, 5].map((n) => (
        <button key={n} onClick={() => setInt(n)} className={`w-11 h-11 rounded-full font-bold border-2 ${int === n ? "text-bg" : "text-ink"}`} style={{ borderColor: CORES[n], background: int === n ? CORES[n] : "transparent" }}>{n}</button>
      ))}<span className="note self-center ml-1">{int <= 2 ? "leve" : int === 3 ? "moderada" : "forte"}</span></div>
      <label className="flex items-center gap-2 mb-2"><input type="checkbox" className="w-[18px] h-[18px] accent-teal" checked={rem} onChange={(e) => setRem(e.target.checked)} /> Usei remédio (bombinha etc.)</label>
      <input className="in mb-2" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={1000} placeholder="Algo diferente? (poeira, frio, treino, cheiro forte…)" />
      <input type="datetime-local" className="in !w-auto mb-3" value={quando} onChange={(e) => setQuando(e.target.value)} aria-label="Quando" />
      <div><button className="btn" disabled={pend} onClick={() => enviar({ tipo, intensidade: int, usou_remedio: rem, notas: notas.trim() || undefined, quando: paraISO(quando) })}>{pend ? "Salvando…" : "Registrar"}</button></div>
    </div>
  );
}

function FormRemedio({ meus, pend, enviar }: { meus: { nome: string; dose?: string }[]; pend: boolean; enviar: (d: { nome: string; dose?: string; quando: string }) => void }) {
  const [nome, setNome] = useState("");
  const [dose, setDose] = useState("");
  const [quando, setQuando] = useState(agoraLocal);
  return (
    <div className="card" style={{ borderColor: "var(--color-teal)" }}>
      <div className="card-t">Qual remédio?</div>
      {meus.length > 0 && <div className="flex gap-1.5 flex-wrap mb-3">{meus.map((m) => <button key={m.nome} className="chip" disabled={pend} onClick={() => enviar({ nome: m.nome, dose: m.dose, quando: paraISO(quando) })}>💊 {m.nome}{m.dose ? ` · ${m.dose}` : ""}</button>)}</div>}
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr] mb-2">
        <input className="in" value={nome} onChange={(e) => setNome(e.target.value)} placeholder={meus.length ? "Outro remédio" : "Nome do remédio"} maxLength={100} />
        <input className="in" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="Dose" maxLength={100} />
      </div>
      <input type="datetime-local" className="in !w-auto mb-3" value={quando} onChange={(e) => setQuando(e.target.value)} aria-label="Quando" />
      <div><button className="btn" disabled={pend || !nome.trim()} onClick={() => enviar({ nome: nome.trim(), dose: dose.trim() || undefined, quando: paraISO(quando) })}>Registrar</button></div>
      <p className="note mt-2">Os remédios de sempre ficam como atalho: cadastre em “Meu perfil”.</p>
    </div>
  );
}

function FormLocal({ pend, definir }: { pend: boolean; definir: (d: { cidade: string } | { lat: number; lng: number }) => void }) {
  const [cidade, setCidade] = useState("");
  return (
    <div className="flex gap-2 flex-wrap">
      <input className="in basis-full" value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="Cidade onde você está" maxLength={100} />
      <button className="btn-g" disabled={pend || cidade.trim().length < 2} onClick={() => definir({ cidade: cidade.trim() })}>Salvar</button>
      <button className="btn-g" disabled={pend} onClick={() => navigator.geolocation?.getCurrentPosition((p) => definir({ lat: p.coords.latitude, lng: p.coords.longitude }), () => alert("Não consegui a localização. Digite a cidade."))}>📍 Onde estou</button>
    </div>
  );
}

function Perfil({ config, pend, salvar }: { config: Config; pend: boolean; salvar: (d: { remedios: { nome: string; dose?: string }[]; fc_max: number | null; fc_repouso: number | null }) => void }) {
  const [remedios, setRemedios] = useState(config.remedios.map((r) => `${r.nome}${r.dose ? " | " + r.dose : ""}`).join("\n"));
  const [fcMax, setFcMax] = useState(config.fc_max?.toString() ?? "");
  const [fcRep, setFcRep] = useState(config.fc_repouso?.toString() ?? "");
  return (
    <details className="card">
      <summary className="card-t cursor-pointer list-none !mb-0">Meu perfil <small>remédios de sempre e coração ▾</small></summary>
      <div className="mt-3">
        <label className="lbl">Remédios de sempre (um por linha, “nome | dose”)</label>
        <textarea className="in min-h-[80px] mb-3" value={remedios} onChange={(e) => setRemedios(e.target.value)} placeholder={"Salbutamol | 2 jatos\nLoratadina | 10 mg"} />
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div><label className="lbl">FC máxima</label><input className="in" inputMode="numeric" value={fcMax} onChange={(e) => setFcMax(e.target.value.replace(/\D/g, ""))} placeholder="ex: 185" /></div>
          <div><label className="lbl">FC de repouso</label><input className="in" inputMode="numeric" value={fcRep} onChange={(e) => setFcRep(e.target.value.replace(/\D/g, ""))} placeholder="ex: 55" /></div>
        </div>
        <button className="btn" disabled={pend} onClick={() => salvar({
          remedios: remedios.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [n, d] = l.split("|").map((x) => x.trim()); return { nome: n, dose: d || undefined }; }),
          fc_max: fcMax ? Number(fcMax) : null, fc_repouso: fcRep ? Number(fcRep) : null,
        })}>Salvar perfil</button>
        <p className="note mt-2">A FC máxima e a de repouso servem para as zonas de treino (módulo Atividades, em breve).</p>
      </div>
    </details>
  );
}
