"use client";
import { useState, useSyncExternalStore } from "react";

// Passo a passo do Atalho que manda as fotos novas do iPhone para a pasta "iPhone" do Drive,
// sozinho, ao chegar no Wi-Fi de casa ou ao pôr o celular para carregar.
export default function AtalhoFotos() {
  const [aberto, setAberto] = useState(false);
  const origem = useSyncExternalStore(() => () => {}, () => window.location.origin, () => "");
  const url = `${origem}/api/drive/iphone`;
  const [ok, setOk] = useState<string | null>(null);
  const copiar = (t: string) => navigator.clipboard?.writeText(t).then(() => setOk(t), () => {});
  const linkUrl = (u: string) => (
    <span className="inline-flex items-center gap-1.5 flex-wrap"><code className="text-[13px] break-all bg-white/5 rounded px-1.5 py-0.5">{u}</code>
      <button className="note text-teal font-semibold text-[13px]" onClick={() => copiar(u)}>{ok === u ? "copiado" : "copiar"}</button></span>
  );

  return (
    <div className="card mb-3.5">
      <div className="row">
        <div className="flex-1">
          <div className="card-t !mb-0.5">📱 Fotos do iPhone automáticas</div>
          <p className="note text-[13px]">Toda foto nova vai para a pasta <b>iPhone</b> quando o celular chega no Wi-Fi de casa ou vai para a tomada.</p>
        </div>
        <button className="btn-g !min-h-[36px] !py-1 text-sm" onClick={() => setAberto(!aberto)}>{aberto ? "Fechar" : "Como configurar"}</button>
      </div>
      {aberto && (
        <div className="mt-3 grid gap-3 text-[15px] leading-relaxed">
          <p className="note">Use a mesma chave do Atalho do sono (tela Saúde → “Sono do Apple Watch”), no formato <b>Bearer ep_…</b>. Em todas as ações “Obter conteúdo de URL” abaixo, toque na setinha e adicione o cabeçalho <b>Authorization</b> com essa chave.</p>
          <div>
            <b>Monte o Atalho “Fotos → Estúdio”</b>
            <ol className="list-decimal pl-5 mt-1 grid gap-2">
              <li><b>Obter conteúdo de URL</b>: {linkUrl(url)} (método <b>GET</b>, com o Authorization). O Estúdio responde a data da última foto que recebeu.</li>
              <li><b>Obter Datas</b> (do Conteúdo do URL).</li>
              <li><b>Encontrar Fotos</b>: filtro <b>Data da Captura</b> <i>é posterior a</i> <b>Datas</b>; Ordenar por <b>Data da Captura</b>, <b>Mais Antiga Primeiro</b>; ligue <b>Limite</b> = 50.</li>
              <li><b>Repetir com Cada</b> (com as Fotos). Dentro dela, duas ações:
                <ol className="list-[lower-alpha] pl-5 mt-1 grid gap-1.5">
                  <li><b>Obter conteúdo de URL</b>: {linkUrl(url)}, método <b>POST</b>, com o Authorization; Corpo <b>JSON</b> com os campos de texto <b>nome</b> = Item da Repetição → <i>Nome</i> e <b>data</b> = Item da Repetição → <i>Data da Captura</i> (formato ISO 8601, com hora). O Estúdio responde um link.</li>
                  <li><b>Obter conteúdo de URL</b>: no lugar do endereço, a variável <b>Conteúdo do URL</b> (o link da ação anterior); método <b>PUT</b>; Corpo <b>Arquivo</b> = <b>Item da Repetição</b>. Aqui <u>não</u> vai o Authorization.</li>
                </ol>
              </li>
              <li>Depois do “Parar Repetição”: <b>Obter conteúdo de URL</b>: {linkUrl(`${url}/fim`)}, método <b>POST</b>, com o Authorization.</li>
              <li><b>Mostrar Notificação</b> com o Conteúdo do URL (“📷 12 fotos novas no Drive”).</li>
            </ol>
            <p className="note text-[13px] mt-1">Rode uma vez à mão e permita o acesso às Fotos. Na primeira vez ele manda as fotos das últimas 24 h; depois, só o que for novo.</p>
          </div>
          <div>
            <b>Para rodar sozinho</b>
            <p className="note">Atalhos → <b>Automação</b> → + → <b>Wi-Fi</b> → escolha a rede de casa → <b>Executar Imediatamente</b> → “Fotos → Estúdio”. Crie outra igual com <b>Carregador → Está Conectado</b>, para rodar toda noite. Como só manda o que é novo, rodar várias vezes não duplica nada.</p>
          </div>
        </div>
      )}
    </div>
  );
}
