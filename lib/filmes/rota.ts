// Polyline do Strava (formato Google) → pontos normalizados 0..1, mantendo a proporção do mapa.
export function decodificar(str: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let r = 0, sh = 0, b: number;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < str.length);
      const d = r & 1 ? ~(r >> 1) : r >> 1;
      if (k === 0) lat += d; else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

export function normalizar(poly: string | null, max = 300): [number, number][] {
  if (!poly) return [];
  const pts = decodificar(poly);
  if (pts.length < 2) return [];
  const cos = Math.cos((pts.reduce((s, p) => s + p[0], 0) / pts.length) * Math.PI / 180);
  const xy = pts.map(([la, ln]) => [ln * cos, -la] as [number, number]);
  const passo = Math.max(1, Math.ceil(xy.length / max));
  const amostra = xy.filter((_, k) => k % passo === 0 || k === xy.length - 1);
  const xs = amostra.map((p) => p[0]), ys = amostra.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), lado = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
  const dx = (1 - (Math.max(...xs) - x0) / lado) / 2, dy = (1 - (Math.max(...ys) - y0) / lado) / 2; // centraliza
  return amostra.map(([x, y]) => [Math.round(((x - x0) / lado + dx) * 1000) / 1000, Math.round(((y - y0) / lado + dy) * 1000) / 1000]);
}
