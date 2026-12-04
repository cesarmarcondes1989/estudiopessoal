import type { SupabaseClient } from "@supabase/supabase-js";

// Clima e qualidade do ar do dia, pelo Open-Meteo (grátis, sem chave).

export async function geocodificar(nome: string) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(nome)}&count=1&language=pt&format=json`, { cache: "no-store" });
  const d = r.ok ? await r.json() : null;
  const x = d?.results?.[0];
  return x ? { cidade: [x.name, x.admin1, x.country_code].filter(Boolean).join(", "), lat: x.latitude as number, lng: x.longitude as number } : null;
}

const media = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => typeof x === "number"); return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null; };

/** Busca os últimos `dias` dias (incluindo hoje) e grava em saude_ambiente. */
export async function atualizarAmbiente(sb: SupabaseClient, local: { lat: number; lng: number; cidade: string | null }, dias = 7) {
  const tz = "America%2FSao_Paulo", passado = Math.min(Math.max(dias - 1, 0), 60);
  const [clima, ar] = await Promise.all([
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${local.lat}&longitude=${local.lng}&daily=temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean&past_days=${passado}&forecast_days=1&timezone=${tz}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${local.lat}&longitude=${local.lng}&hourly=pm2_5,pm10,ozone&past_days=${Math.min(passado, 92)}&forecast_days=1&timezone=${tz}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  if (!clima?.daily?.time) return 0;
  const porDia = new Map<string, { pm25: (number | null)[]; pm10: (number | null)[]; o3: (number | null)[] }>();
  (ar?.hourly?.time ?? []).forEach((t: string, i: number) => {
    const d = t.slice(0, 10), v = porDia.get(d) ?? { pm25: [], pm10: [], o3: [] };
    v.pm25.push(ar.hourly.pm2_5?.[i] ?? null); v.pm10.push(ar.hourly.pm10?.[i] ?? null); v.o3.push(ar.hourly.ozone?.[i] ?? null);
    porDia.set(d, v);
  });
  const linhas = (clima.daily.time as string[]).map((dia, i) => {
    const q = porDia.get(dia);
    return {
      dia, cidade: local.cidade,
      temp_min: clima.daily.temperature_2m_min?.[i] ?? null, temp_max: clima.daily.temperature_2m_max?.[i] ?? null,
      umidade: clima.daily.relative_humidity_2m_mean?.[i] ?? null,
      pm25: q ? media(q.pm25) : null, pm10: q ? media(q.pm10) : null, ozonio: q ? media(q.o3) : null,
    };
  });
  const { error } = await sb.from("saude_ambiente").upsert(linhas, { onConflict: "user_id,dia" });
  if (error) throw new Error(error.message);
  return linhas.length;
}
