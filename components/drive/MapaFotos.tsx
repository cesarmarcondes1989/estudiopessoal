"use client";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet.markercluster";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import { useRouter } from "next/navigation";
import { arquivosPorIds, lerGpsAntigas, preencherLugares } from "@/app/(studio)/drive/actions";
import Visualizador from "./Visualizador";
import type { ArquivoTela, DadosMapa, PastaTela } from "./DriveTela";

// Mapa das fotos pelo GPS: pontos agrupados (clique no grupo aproxima) e, embaixo, as fotos da área
// que está na tela. As miniaturas só são buscadas para o que aparece.

const MAX_LISTA = 60;
const ponto = L.divIcon({ className: "", html: '<div style="width:14px;height:14px;border-radius:50%;background:#4fc1c6;border:2px solid #fff;box-shadow:0 0 6px rgba(0,0,0,.5)"></div>', iconSize: [14, 14] });

export default function MapaFotos({ dados, pastas, caminhoDe }: { dados: DadosMapa; pastas: PastaTela[]; caminhoDe: (id: string | null) => string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const pedido = useRef(0);
  const [naArea, setNaArea] = useState(0);
  const [lista, setLista] = useState<ArquivoTela[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [aberto, setAberto] = useState<number | null>(null);
  const [faltam, setFaltam] = useState(dados.temLugar ? dados.semLugar : 0);
  const router = useRouter();
  const [busca, setBusca] = useState<{ lidas: number; achadas: number; fim: boolean } | null>(null);
  async function procurarGps() {
    let cursor: string | null = null, lidas = 0, achadas = 0;
    setBusca({ lidas, achadas, fim: false });
    do {
      const r: { lidas: number; achadas: number; proximo: string | null } | null = await lerGpsAntigas(cursor).catch(() => null);
      if (!r) break;
      lidas += r.lidas; achadas += r.achadas; cursor = r.proximo;
      setBusca({ lidas, achadas, fim: false });
    } while (cursor);
    setBusca({ lidas, achadas, fim: true });
    router.refresh();
  }
  const botaoGps = (
    <div className="flex items-center gap-3 flex-wrap">
      <button className="btn-g !min-h-[36px] !py-1 text-sm" disabled={!!busca && !busca.fim} onClick={procurarGps}>
        {busca && !busca.fim ? `Lendo… ${busca.lidas} fotos, ${busca.achadas} com local` : "Procurar a localização nas fotos já enviadas"}
      </button>
      {busca?.fim && <span className="note text-[13px]">{busca.achadas ? `Achei o local de ${busca.achadas} de ${busca.lidas} fotos.` : `Li ${busca.lidas} fotos e nenhuma tinha GPS gravado.`}</span>}
    </div>
  );

  // monta o mapa uma vez
  useEffect(() => {
    if (!caixa.current || mapa.current || !dados.pontos.length) return;
    const m = L.map(caixa.current, { zoomControl: true, worldCopyJump: true });
    mapa.current = m;
    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      maxZoom: 19, subdomains: "abcd", attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(m);
    const grupo = L.markerClusterGroup({
      showCoverageOnHover: false, maxClusterRadius: 50,
      iconCreateFunction: (c) => {
        const n = c.getChildCount(), t = n < 10 ? 34 : n < 100 ? 42 : 52;
        return L.divIcon({ className: "", iconSize: [t, t], html: `<div style="width:${t}px;height:${t}px;border-radius:50%;background:rgba(79,193,198,.9);border:3px solid #fff;color:#0b1430;font:800 13px system-ui;display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,.4)">${n}</div>` });
      },
    });
    for (const [id, lat, lng] of dados.pontos) {
      const mk = L.marker([lat, lng], { icon: ponto });
      mk.on("click", async () => { const a = await arquivosPorIds([id]); if (a.length) { setLista(a); setAberto(0); } });
      grupo.addLayer(mk);
    }
    m.addLayer(grupo);
    m.fitBounds(L.latLngBounds(dados.pontos.map(([, la, ln]) => [la, ln] as [number, number])), { padding: [50, 50], maxZoom: 13 });

    // fotos da área visível (as mais recentes primeiro)
    let t: ReturnType<typeof setTimeout>;
    const atualizar = () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const b = m.getBounds();
        const dentro = dados.pontos.filter(([, la, ln]) => b.contains([la, ln])).sort((x, y) => (y[3] ?? "").localeCompare(x[3] ?? ""));
        setNaArea(dentro.length);
        const n = ++pedido.current;
        setCarregando(true);
        const arqs = await arquivosPorIds(dentro.slice(0, MAX_LISTA).map((p) => p[0])).catch(() => []);
        if (n === pedido.current) { setLista(arqs); setCarregando(false); }
      }, 350);
    };
    m.on("moveend", atualizar);
    atualizar();
    return () => { clearTimeout(t); m.remove(); mapa.current = null; };
  }, [dados.pontos]);

  // fotos antigas: dá nome aos lugares aos poucos, enquanto a aba está aberta
  useEffect(() => {
    if (!faltam) return;
    let vivo = true;
    (async () => {
      while (vivo) {
        const r = await preencherLugares().catch(() => null);
        if (!r || !vivo) break;
        setFaltam(r.faltam);
        if (!r.faltam || !r.feitos) break;
      }
    })();
    return () => { vivo = false; };
  // só ao abrir a aba
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!dados.pontos.length) return (
    <div className="card">
      <div className="card-t">Nenhuma foto com localização ainda</div>
      <p className="note">O mapa usa o GPS gravado dentro da foto. Fotos tiradas pelo celular com a localização ligada já vêm com ele. As fotos que você já subiu ainda não tiveram o GPS lido: toque no botão abaixo (leva uns minutos para centenas de fotos).</p>
      <div className="mt-3">{botaoGps}</div>
      <p className="note mt-3">No iPhone, ao escolher fotos pelo navegador, toque em <b>Opções</b> no topo da tela e ligue <b>Localização</b>; sem isso o iOS tira o GPS antes de enviar. Do computador (ou exportando pelo app Fotos com a localização), o GPS vem junto.</p>
    </div>
  );

  return (
    <div className="grid gap-3">
      <div ref={caixa} className="rounded-[14px] overflow-hidden border border-line h-[55vh] min-h-[320px] z-0" />
      <div className="flex items-center gap-3 flex-wrap">
        <b>{naArea} foto{naArea === 1 ? "" : "s"} nesta área</b>
        {naArea > MAX_LISTA && <span className="note">mostrando as {MAX_LISTA} mais recentes; aproxime o mapa para ver outras</span>}
        {carregando && <span className="note">carregando…</span>}
        <span className="note ml-auto">{dados.pontos.length} fotos com localização</span>
      </div>
      {botaoGps}
      {!dados.temLugar && <p className="note">Rode a migração <b>0016_drive_lugar.sql</b> no Supabase para as fotos ganharem o nome do lugar (e a busca achar “Ubatuba”, “Lisboa”…).</p>}
      {faltam > 0 && <p className="note">Dando nome aos lugares das fotos antigas… faltam {faltam}. Pode continuar usando; deixe esta aba aberta para ir mais rápido.</p>}
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(110px,1fr))]">
        {lista.map((a, i) => (
          <button key={a.id} className="relative rounded-[10px] overflow-hidden border border-line hover:border-teal aspect-square bg-bg2" onClick={() => setAberto(i)} title={a.lugar ?? a.nome}>
            {a.mini ? <img src={a.mini} alt={a.descricao ?? a.nome} className="w-full h-full object-cover" loading="lazy" /> : <span className="note text-xs p-2 block">{a.nome}</span>}
          </button>
        ))}
      </div>
      {aberto != null && lista[aberto] && (
        <Visualizador key={lista[aberto].id} arquivo={lista[aberto]} pastas={pastas} caminhoDe={caminhoDe}
          anterior={aberto > 0 ? () => setAberto(aberto - 1) : null}
          proximo={aberto < lista.length - 1 ? () => setAberto(aberto + 1) : null}
          fechar={() => setAberto(null)} />
      )}
    </div>
  );
}
