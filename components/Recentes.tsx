export type Cap = { id: number; texto: string; destino: string; criado_em: string };
const quando = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return min <= 1 ? "agora" : `${min} min`;
  if (min < 1440) return `${Math.round(min / 60)} h`;
  return `${Math.round(min / 1440)} d`;
};
export default function Recentes({ itens }: { itens: Cap[] }) {
  return (
    <div className="card">
      <div className="card-t">Guardado recentemente <small>pela captura</small></div>
      {itens.length ? itens.map((c) => (
        <div key={c.id} className="row"><span className="tag">{c.destino}</span><span>{c.texto}</span><span className="val note">{quando(c.criado_em)}</span></div>
      )) : <p className="note">O que você anotar aparece aqui.</p>}
    </div>
  );
}
