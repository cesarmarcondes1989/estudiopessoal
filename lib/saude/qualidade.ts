// Qualidade de uma noite de sono, com os motivos em português. Referências gerais para adultos:
// 7–9 h dormindo, eficiência (dormindo ÷ tempo na cama) acima de 85%, ~13–23% de sono profundo e
// ~20–25% de REM. O Apple Watch costuma medir menos profundo do que laboratório, então as faixas são folgadas.

export type NoiteSono = {
  dia: string; horas: number | null; deitou?: string | null; acordou?: string | null;
  leve_min?: number | null; profundo_min?: number | null; rem_min?: number | null; acordado_min?: number | null;
  spo2_media?: number | null; fc_repouso?: number | null; resp_media?: number | null;
};
export type Avaliacao = { nota: number; rotulo: "Boa" | "Ok" | "Ruim"; cor: string; motivos: string[]; eficiencia: number | null };

export const hm = (h: number) => `${Math.floor(h)}h${String(Math.round((h % 1) * 60) % 60).padStart(2, "0")}`;

export function avaliarNoite(n: NoiteSono): Avaliacao | null {
  if (n.horas == null) return null;
  const h = Number(n.horas), motivos: string[] = [];
  let nota = 0;

  if (h >= 7 && h <= 9) { nota += 50; motivos.push(`boa duração (${hm(h)})`); }
  else if (h > 9) { nota += 40; motivos.push(`dormiu bastante (${hm(h)})`); }
  else if (h >= 6) { nota += 35; motivos.push(`um pouco curto (${hm(h)})`); }
  else if (h >= 5) { nota += 20; motivos.push(`curto: só ${hm(h)}`); }
  else { nota += 5; motivos.push(`muito curto: só ${hm(h)}`); }

  let eficiencia: number | null = null;
  if (n.deitou && n.acordou) {
    const cama = (Date.parse(n.acordou) - Date.parse(n.deitou)) / 3600e3;
    if (cama > 0) eficiencia = Math.min(1, h / cama);
  }
  if (eficiencia == null) nota += 15;
  else if (eficiencia >= 0.9) nota += 20;
  else if (eficiencia >= 0.85) nota += 15;
  else if (eficiencia >= 0.75) { nota += 8; motivos.push(`${Math.round((1 - eficiencia) * 100)}% do tempo na cama acordado`); }
  else { nota += 2; motivos.push(`muito tempo acordado na cama (${Math.round((1 - eficiencia) * 100)}%)`); }

  if (n.profundo_min != null && n.rem_min != null && h > 0) {
    const prof = n.profundo_min / (h * 60), rem = n.rem_min / (h * 60);
    if (prof >= 0.13) nota += 10; else if (prof >= 0.08) nota += 6; else { nota += 2; motivos.push(`pouco sono profundo (${n.profundo_min} min)`); }
    if (rem >= 0.18) nota += 10; else if (rem >= 0.12) nota += 6; else { nota += 2; motivos.push(`pouco REM (${n.rem_min} min)`); }
  } else nota += 15;

  if (n.acordado_min != null && n.acordado_min > 45) { nota -= 5; motivos.push(`acordou bastante durante a noite (${n.acordado_min} min)`); }
  if (n.spo2_media != null && Number(n.spo2_media) < 94) { nota -= 5; motivos.push(`saturação média baixa (${Number(n.spo2_media).toFixed(0)}%)`); }

  nota = Math.max(0, Math.min(100, Math.round(nota * (100 / 90)))); // 90 pontos possíveis antes dos descontos
  const rotulo = nota >= 75 ? "Boa" : nota >= 55 ? "Ok" : "Ruim";
  return { nota, rotulo, cor: rotulo === "Boa" ? "#5fd39a" : rotulo === "Ok" ? "#f7e463" : "#e8452c", motivos, eficiencia };
}

/** Minutos depois das 18h em que deitou (para medir a regularidade do horário). */
const deitouMin = (iso: string) => {
  const [hh, mm] = new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).split(":").map(Number);
  return ((hh - 18 + 24) % 24) * 60 + mm;
};

export function resumoSono(noites: NoiteSono[]) {
  const com = noites.filter((n) => n.horas != null).sort((a, b) => b.dia.localeCompare(a.dia));
  const sem1 = com.slice(0, 7), sem2 = com.slice(7, 14);
  const media = (l: NoiteSono[]) => (l.length ? l.reduce((t, n) => t + Number(n.horas), 0) / l.length : null);
  const notaMedia = (l: NoiteSono[]) => { const a = l.map(avaliarNoite).filter(Boolean) as Avaliacao[]; return a.length ? Math.round(a.reduce((t, x) => t + x.nota, 0) / a.length) : null; };
  const horarios = sem1.filter((n) => n.deitou).map((n) => deitouMin(n.deitou!));
  let desvio: number | null = null;
  if (horarios.length >= 3) { const m = horarios.reduce((a, b) => a + b, 0) / horarios.length; desvio = Math.round(Math.sqrt(horarios.reduce((t, x) => t + (x - m) ** 2, 0) / horarios.length)); }
  const curtas = sem1.filter((n) => Number(n.horas) < 6).length;
  return { horas7: media(sem1), horasAntes: media(sem2), nota7: notaMedia(sem1), notaAntes: notaMedia(sem2), noites7: sem1.length, desvioDeitarMin: desvio, curtas7: curtas };
}
