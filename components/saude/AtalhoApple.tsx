"use client";
import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { apagarChaveAtalho, gerarChaveAtalho } from "@/app/(studio)/saude/actions";

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

// Configuração do Atalho do iPhone que lê o sono do Apple Saúde e manda para o Estúdio.
export default function AtalhoApple({ temChave, usadoEm, ultimaNoite }: { temChave: boolean; usadoEm: string | null; ultimaNoite: string | null }) {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [chave, setChave] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [aberto, setAberto] = useState(!temChave);
  const origem = useSyncExternalStore(() => () => {}, () => window.location.origin, () => "");
  const url = `${origem}/api/saude/apple`;
  const copiar = (t: string) => navigator.clipboard?.writeText(t).then(() => setMsg("Copiado."), () => setMsg("Não deu para copiar; selecione e copie à mão."));

  return (
    <div className="card mt-3.5">
      <div className="row">
        <div className="flex-1">
          <div className="card-t !mb-0.5">Sono do Apple Watch (Atalho do iPhone)</div>
          <p className="note text-[13px]">
            {usadoEm ? `Último envio: ${quando(usadoEm)}${ultimaNoite ? ` · última noite registrada: ${ultimaNoite.split("-").reverse().join("/")}` : ""}` : temChave ? "Chave criada; o Atalho ainda não mandou nada." : "Ainda não configurado."}
          </p>
        </div>
        <button className="btn-g !min-h-[36px] !py-1 text-sm" onClick={() => setAberto(!aberto)}>{aberto ? "Fechar" : "Como configurar"}</button>
      </div>

      {aberto && (
        <div className="mt-3 grid gap-3 text-[15px] leading-relaxed">
          <div>
            <b>1. Gere a sua chave</b>
            <p className="note">Ela vale só para mandar dados de saúde. Gerar outra desliga a anterior.</p>
            <div className="flex gap-2 flex-wrap mt-2">
              <button className="btn" disabled={pend} onClick={() => start(async () => { const r = await gerarChaveAtalho(); if (r.ok) { setChave(r.chave); setMsg(null); router.refresh(); } else setMsg(r.erro); })}>{temChave ? "Gerar nova chave" : "Gerar chave"}</button>
              {temChave && <button className="btn-g" disabled={pend} onClick={() => { if (confirm("Desligar a chave? O Atalho para de funcionar.")) start(async () => { await apagarChaveAtalho(); setChave(null); router.refresh(); }); }}>Desligar</button>}
            </div>
            {chave && (
              <div className="mt-2 p-2.5 rounded-lg bg-white/5">
                <p className="note text-[13px] mb-1">Copie agora: ela não aparece de novo.</p>
                <code className="break-all text-sm">Bearer {chave}</code>
                <div><button className="note text-teal font-semibold mt-1" onClick={() => copiar(`Bearer ${chave}`)}>copiar</button></div>
              </div>
            )}
            {msg && <p className="note mt-1">{msg}</p>}
          </div>

          <div>
            <b>2. Monte o Atalho</b> <span className="note">(app Atalhos → + → novo atalho “Sono → Estúdio”)</span>
            <ol className="list-decimal pl-5 mt-1 grid gap-1.5">
              <li>Ação <b>Encontrar Amostras de Saúde</b>: tipo <b>Análise do Sono</b>; filtro <b>Data de Início</b> <i>está nos últimos</i> <b>2 dias</b>.</li>
              <li>Ação <b>Repetir com Cada</b> (com as Amostras de Saúde). Dentro dela, uma ação <b>Texto</b> com:
                <div className="mt-1 p-2 rounded-lg bg-white/5 text-sm"><b>Data de Início</b> | <b>Data de Término</b> | <b>Valor</b></div>
                <span className="note text-[13px]">As três são variáveis do “Item da Repetição” (toque na variável → escolha a propriedade). Em cada data, toque nela → <b>Formato da Data: ISO 8601</b> e ligue <b>Incluir Hora</b>. Separe com a barra “|”, sem espaços.</span>
              </li>
              <li>Depois do “Fim da Repetição”: ação <b>Combinar Texto</b> (Resultados da Repetição) com <b>Nova Linha</b>.</li>
              <li>Ação <b>Obter Conteúdo do URL</b>:
                <div className="mt-1 p-2 rounded-lg bg-white/5 text-sm break-all">{url} <button className="note text-teal font-semibold ml-1" onClick={() => copiar(url)}>copiar</button></div>
                Toque em “Mostrar Mais”: <b>Método POST</b>; em <b>Cabeçalhos</b>, adicione <b>Authorization</b> com o valor <b>Bearer ep_…</b> (a chave do passo 1); em <b>Corpo da Solicitação</b>, escolha <b>JSON</b> e adicione o campo de texto <b>sono</b> com o <b>Texto Combinado</b>.
              </li>
              <li>Ação <b>Mostrar Notificação</b> com o <b>Conteúdo do URL</b> (o Estúdio responde algo como “😴 Noite de 04/12: 7h05 dormindo”).</li>
            </ol>
            <p className="note text-[13px] mt-1">Rode o Atalho uma vez à mão: o iPhone pede permissão para ler o sono no Apple Saúde. Permita.</p>
          </div>

          <div>
            <b>3. Para rodar sozinho todo dia</b>
            <p className="note">Atalhos → <b>Automação</b> → + → <b>Hora do Dia</b> (ex.: 9h, depois que o relógio já sincronizou as fases do sono) → Diariamente → <b>Executar Imediatamente</b> → escolha “Sono → Estúdio”. Se você usa o Foco Sono, a opção <b>Despertar</b> também funciona. Mandar de novo a mesma noite não duplica nada.</p>
          </div>

          <details>
            <summary className="cursor-pointer"><b>Extra: FC em repouso, saturação e respiração</b></summary>
            <p className="note mt-1">Repita os passos 2.1 a 2.3 para cada medida, com Texto <b>Data de Início</b> | <b>Valor</b> (data em ISO 8601), e adicione no mesmo corpo JSON os campos <b>fc_repouso</b> (Frequência Cardíaca em Repouso), <b>spo2</b> (Saturação de Oxigênio) e <b>resp</b> (Frequência Respiratória). Saturação e respiração da noite entram no dia em que você acordou.</p>
          </details>
        </div>
      )}
    </div>
  );
}
