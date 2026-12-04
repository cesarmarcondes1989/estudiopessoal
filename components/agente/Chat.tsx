"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export type Fala = { papel: "voce" | "agente"; texto: string; ferramentas: string[] };
const ROTULOS: Record<string, string> = {
  ver_tarefas: "Tarefas", ver_patrimonio: "Patrimônio", ver_vagas: "Vagas", ver_criacao: "Criação",
  ver_mentimeter: "Mentimeter", ver_anotacoes: "Anotações", ver_drive: "Drive", ver_filmes: "Filmes", ver_saude: "Saúde", ver_atividades: "Atividades",
  propor_criar_tarefa: "Proposta", propor_atualizar_tarefa: "Proposta", propor_concluir_tarefa: "Proposta",
};
const SUGESTOES = [
  "O que eu deveria fazer hoje?",
  "Como está meu patrimônio em relação à meta?",
  "Quais candidaturas estão paradas há muito tempo?",
  "Detalhe a minha tarefa mais importante com um checklist",
];

export default function Chat({ conversaId, falasIniciais }: { conversaId: string | null; falasIniciais: Fala[] }) {
  const router = useRouter();
  const [id, setId] = useState(conversaId);
  const [falas, setFalas] = useState(falasIniciais);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  useEffect(() => { fim.current?.scrollIntoView({ block: "nearest" }); }, [falas, pensando]);

  async function enviar(t: string) {
    const msg = t.trim();
    if (!msg || pensando) return;
    setErro(null); setTexto(""); setPensando(true);
    setFalas((f) => [...f, { papel: "voce", texto: msg, ferramentas: [] }]);
    try {
      const r = await fetch("/api/agente", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversaId: id, texto: msg }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro);
      setFalas(d.falas);
      if (!id) { setId(d.conversaId); window.history.replaceState(null, "", `/agente?c=${d.conversaId}`); }
      router.refresh(); // atualiza a lista de propostas
    } catch (e) {
      setFalas((f) => f.slice(0, -1)); setTexto(msg);
      setErro((e as Error).message || "Não consegui responder agora.");
    } finally { setPensando(false); }
  }

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-3 min-h-[200px]">
        {!falas.length && (
          <div>
            <p className="note mb-2">Pergunte qualquer coisa sobre seus módulos. O agente consulta os dados e, quando fizer sentido, propõe ações para você aprovar.</p>
            <div className="flex gap-1.5 flex-wrap">{SUGESTOES.map((s) => <button key={s} className="chip" onClick={() => enviar(s)}>{s}</button>)}</div>
          </div>
        )}
        {falas.map((f, i) => (
          <div key={i} className={f.papel === "voce" ? "self-end max-w-[85%] bg-blue rounded-[14px] rounded-br-[4px] px-3.5 py-2.5" : "max-w-[92%]"}>
            {f.ferramentas.length > 0 && (
              <div className="flex gap-1 flex-wrap mb-1.5">
                {[...new Set(f.ferramentas.map((x) => ROTULOS[x] ?? x))].map((x) => <span key={x} className="tag">{x === "Proposta" ? "✦ proposta criada" : `consultou ${x}`}</span>)}
              </div>
            )}
            {f.texto && <p className="whitespace-pre-wrap leading-relaxed">{f.texto}</p>}
          </div>
        ))}
        {pensando && <p className="note">Consultando os módulos…</p>}
        <div ref={fim} />
      </div>
      {erro && <p className="note dn mt-2">{erro}</p>}
      <form className="flex gap-2 mt-4" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
        <textarea className="in min-h-[46px] max-h-40" rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000}
          placeholder="Pergunte ou peça algo ao agente" aria-label="Mensagem para o agente"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(texto); } }} />
        <button className="btn" disabled={pensando || !texto.trim()}>Enviar</button>
      </form>
    </div>
  );
}
