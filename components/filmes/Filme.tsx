import { AbsoluteFill, Img, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { ABERTURA_S, FECHO_S, FPS, TRANSICAO_F, type Cena, type Roteiro } from "@/lib/filmes/tipos";

// Composição do Remotion: abertura → cenas (fotos com movimento lento, títulos, números) → fechamento.
// Usada no player (prévia) e no renderizador do navegador (MP4).

export type PropsFilme = { roteiro: Roteiro; urls: Record<string, string> };

const FONTE = "'Red Hat Display', var(--font-display), system-ui, sans-serif";
const FUNDO = "#0b1430";

function Abertura({ titulo, subtitulo, cor }: { titulo: string; subtitulo?: string | null; cor: string }) {
  const f = useCurrentFrame(), { fps, width } = useVideoConfig();
  const s = spring({ frame: f, fps, config: { damping: 200 } });
  const sai = interpolate(f, [ABERTURA_S * FPS - TRANSICAO_F, ABERTURA_S * FPS], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const base = width / 1080;
  return (
    <AbsoluteFill style={{ background: FUNDO, justifyContent: "center", alignItems: "center", opacity: sai, padding: 90 * base }}>
      <div style={{ width: 120 * base, height: 10 * base, borderRadius: 10, background: cor, marginBottom: 50 * base, transform: `scaleX(${s})` }} />
      <div style={{ fontFamily: FONTE, fontWeight: 900, color: "#fff", fontSize: 110 * base, lineHeight: 1.02, textAlign: "center", letterSpacing: "-0.03em", transform: `translateY(${(1 - s) * 60}px)`, opacity: s }}>{titulo}</div>
      {subtitulo && <div style={{ fontFamily: FONTE, fontWeight: 500, color: "rgba(255,255,255,.75)", fontSize: 44 * base, marginTop: 36 * base, textAlign: "center", opacity: interpolate(f, [12, 30], [0, 1], { extrapolateRight: "clamp" }) }}>{subtitulo}</div>}
    </AbsoluteFill>
  );
}

function Foto({ url, legenda, i, duracao, cor }: { url: string | undefined; legenda?: string | null; i: number; duracao: number; cor: string }) {
  const f = useCurrentFrame(), { width } = useVideoConfig(), base = width / 1080;
  const t = interpolate(f, [0, duracao], [0, 1], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.ease) });
  const zoomIn = i % 2 === 0;
  const escala = zoomIn ? 1.04 + 0.12 * t : 1.16 - 0.12 * t;
  const dir = [[-1, 0], [1, 0], [0, -1], [0, 1]][i % 4];
  const entra = interpolate(f, [0, TRANSICAO_F], [0, 1], { extrapolateRight: "clamp" });
  const leg = interpolate(f, [TRANSICAO_F, TRANSICAO_F + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: FUNDO, opacity: entra }}>
      {url && <Img src={url} crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${escala}) translate(${dir[0] * 2.5 * t}%, ${dir[1] * 2.5 * t}%)` }} />}
      {legenda && (
        <AbsoluteFill style={{ justifyContent: "flex-end" }}>
          <div style={{ background: "linear-gradient(transparent, rgba(5,10,30,.85))", padding: `${140 * base}px ${70 * base}px ${110 * base}px` }}>
            <div style={{ width: 70 * base, height: 7 * base, borderRadius: 7, background: cor, marginBottom: 22 * base, opacity: leg }} />
            <div style={{ fontFamily: FONTE, fontWeight: 800, color: "#fff", fontSize: 58 * base, lineHeight: 1.1, opacity: leg, transform: `translateY(${(1 - leg) * 30}px)` }}>{legenda}</div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
}

function Cartao({ cena, cor }: { cena: Extract<Cena, { tipo: "titulo" | "numero" }>; cor: string }) {
  const f = useCurrentFrame(), { fps, width } = useVideoConfig(), base = width / 1080;
  const s = spring({ frame: f, fps, config: { damping: 14, mass: 0.7 } });
  const entra = interpolate(f, [0, TRANSICAO_F], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: FUNDO, opacity: entra, justifyContent: "center", alignItems: "center", padding: 90 * base, textAlign: "center" }}>
      {cena.tipo === "numero" ? (<>
        <div style={{ fontFamily: FONTE, fontWeight: 900, color: cor, fontSize: 190 * base, letterSpacing: "-0.04em", transform: `scale(${0.6 + 0.4 * s})` }}>{cena.valor}</div>
        <div style={{ fontFamily: FONTE, fontWeight: 600, color: "rgba(255,255,255,.85)", fontSize: 54 * base, marginTop: 20 * base, opacity: s }}>{cena.rotulo}</div>
      </>) : (<>
        <div style={{ fontFamily: FONTE, fontWeight: 900, color: "#fff", fontSize: 96 * base, lineHeight: 1.05, letterSpacing: "-0.03em", transform: `translateY(${(1 - s) * 50}px)`, opacity: s }}>{cena.texto}</div>
        {cena.sub && <div style={{ fontFamily: FONTE, fontWeight: 500, color: "rgba(255,255,255,.75)", fontSize: 44 * base, marginTop: 30 * base, opacity: s }}>{cena.sub}</div>}
        <div style={{ width: 90 * base, height: 8 * base, borderRadius: 8, background: cor, marginTop: 44 * base, transform: `scaleX(${s})` }} />
      </>)}
    </AbsoluteFill>
  );
}

function Pedal({ cena, cor, duracao }: { cena: Extract<Cena, { tipo: "pedal" }>; cor: string; duracao: number }) {
  const f = useCurrentFrame(), { fps, width, height } = useVideoConfig(), base = width / 1080;
  const entra = interpolate(f, [0, TRANSICAO_F], [0, 1], { extrapolateRight: "clamp" });
  const t = interpolate(f, [TRANSICAO_F, duracao - TRANSICAO_F - 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const s = spring({ frame: f - 6, fps, config: { damping: 200 } });
  const vertical = height > width;
  const lado = vertical ? width * 0.84 : height * 0.72;
  const P = cena.pontos.map(([x, y]) => [(0.06 + x * 0.88) * lado, (0.06 + y * 0.88) * lado] as const);
  const segs = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1]));
  const total = segs.reduce((a, b) => a + b, 0) || 1;
  // ponto da frente da linha
  let alvo = total * t, k = 0;
  while (k < segs.length && alvo > segs[k]) { alvo -= segs[k]; k++; }
  const a = P[Math.min(k, P.length - 1)], b = P[Math.min(k + 1, P.length - 1)], fr = segs[k] ? alvo / segs[k] : 0;
  const ponta = a && b ? [a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr] : null;
  const d = P.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const num = (v: number, casas = 0) => (v * t).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
  const dados = [
    { v: num(cena.km, 1), r: "km" }, { v: num(cena.elevacao), r: "m de subida" }, { v: cena.tempo, r: "pedalando" },
    ...(cena.fc ? [{ v: String(Math.round(cena.fc * t)), r: "bpm médio" }] : []),
  ];
  return (
    <AbsoluteFill style={{ background: FUNDO, opacity: entra, flexDirection: vertical ? "column" : "row", alignItems: "center", justifyContent: "center", gap: 50 * base, padding: 70 * base }}>
      {P.length > 1 && (
        <svg width={lado} height={lado} viewBox={`-20 -20 ${lado + 40} ${lado + 40}`} style={{ flexShrink: 0 }}>
          <path d={d} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth={8 * base} strokeLinejoin="round" strokeLinecap="round" />
          <path d={d} fill="none" stroke={cor} strokeWidth={9 * base} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={total} strokeDashoffset={total * (1 - t)} style={{ filter: `drop-shadow(0 0 ${12 * base}px ${cor})` }} />
          <circle cx={P[0][0]} cy={P[0][1]} r={11 * base} fill="#fff" />
          {ponta && t > 0 && <circle cx={ponta[0]} cy={ponta[1]} r={16 * base} fill={cor} stroke="#fff" strokeWidth={5 * base} />}
        </svg>
      )}
      <div style={{ opacity: s, transform: `translateY(${(1 - s) * 40}px)`, textAlign: vertical ? "center" : "left", maxWidth: vertical ? "100%" : width * 0.4 }}>
        <div style={{ fontFamily: FONTE, fontWeight: 600, color: cor, fontSize: 34 * base, letterSpacing: ".08em", textTransform: "uppercase" }}>🚴 {cena.data}</div>
        <div style={{ fontFamily: FONTE, fontWeight: 900, color: "#fff", fontSize: 64 * base, lineHeight: 1.08, margin: `${14 * base}px 0 ${30 * base}px` }}>{cena.legenda || cena.nome}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: `${24 * base}px ${50 * base}px` }}>
          {dados.map((x) => (
            <div key={x.r}>
              <div style={{ fontFamily: FONTE, fontWeight: 900, color: "#fff", fontSize: 76 * base, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums" }}>{x.v}</div>
              <div style={{ fontFamily: FONTE, fontWeight: 500, color: "rgba(255,255,255,.7)", fontSize: 32 * base }}>{x.r}</div>
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
}

function Fecho({ texto, cor }: { texto?: string | null; cor: string }) {
  const f = useCurrentFrame(), { width } = useVideoConfig(), base = width / 1080;
  const o = interpolate(f, [0, TRANSICAO_F, FECHO_S * FPS - 10, FECHO_S * FPS], [0, 1, 1, 0], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: FUNDO, opacity: o, justifyContent: "center", alignItems: "center", padding: 90 * base, textAlign: "center" }}>
      {texto && <div style={{ fontFamily: FONTE, fontWeight: 800, color: "#fff", fontSize: 70 * base, lineHeight: 1.1, marginBottom: 50 * base }}>{texto}</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 20 * base }}>
        <div style={{ width: 46 * base, height: 46 * base, borderRadius: 12 * base, background: `conic-gradient(from 200deg, #3b4fd8, #4fc1c6, ${cor}, #e8452c, #3b4fd8)` }} />
        <div style={{ fontFamily: FONTE, fontWeight: 800, color: "rgba(255,255,255,.9)", fontSize: 40 * base }}>Estúdio Pessoal</div>
      </div>
    </AbsoluteFill>
  );
}

export default function Filme({ roteiro, urls }: PropsFilme) {
  const cor = roteiro.cor ?? "#f7e463";
  // cada cena começa TRANSICAO_F quadros antes de a anterior acabar (dissolve)
  const durs = roteiro.cenas.map((c) => Math.round(c.segundos * FPS) + TRANSICAO_F);
  const inicios = durs.map((_, i) => ABERTURA_S * FPS - TRANSICAO_F + durs.slice(0, i).reduce((t, d) => t + d - TRANSICAO_F, 0));
  const inicio = ABERTURA_S * FPS - TRANSICAO_F + durs.reduce((t, d) => t + d - TRANSICAO_F, 0);
  const blocos = roteiro.cenas.map((c, i) => (
    <Sequence key={i} from={inicios[i]} durationInFrames={durs[i]} premountFor={30}>
      {c.tipo === "foto" ? <Foto url={urls[c.arquivo_id]} legenda={c.legenda} i={i} duracao={durs[i]} cor={cor} />
        : c.tipo === "pedal" ? <Pedal cena={c} cor={cor} duracao={durs[i]} /> : <Cartao cena={c} cor={cor} />}
    </Sequence>
  ));
  return (
    <AbsoluteFill style={{ background: FUNDO }}>
      <Sequence durationInFrames={ABERTURA_S * FPS}><Abertura titulo={roteiro.titulo} subtitulo={roteiro.subtitulo} cor={cor} /></Sequence>
      {blocos}
      <Sequence from={inicio} durationInFrames={FECHO_S * FPS + TRANSICAO_F}><Fecho texto={roteiro.encerramento} cor={cor} /></Sequence>
    </AbsoluteFill>
  );
}
