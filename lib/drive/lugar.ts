import type { SupabaseClient } from "@supabase/supabase-js";

// GPS da foto → nome do lugar. Usa o OpenStreetMap (Nominatim; Photon como reserva) e reaproveita o
// nome de outra foto a menos de ~500 m, para não repetir consultas (o Nominatim pede no máximo 1 por segundo).

const UA = "EstudioPessoal/1.0 (app pessoal)";
type End = Record<string, string | undefined>;

function montar(e: End) {
  const local = e.suburb ?? e.neighbourhood ?? e.quarter ?? e.village ?? e.hamlet ?? e.city_district ?? e.tourism ?? e.leisure;
  const cidade = e.city ?? e.town ?? e.municipality ?? e.village ?? e.county;
  const partes = [local, cidade, e.state, e.country].filter((x): x is string => !!x);
  return [...new Set(partes)].join(", ");
}

export async function nomeDoLugar(lat: number, lng: number): Promise<string> {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=14&accept-language=pt-BR`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (r.ok) { const d = await r.json(); if (d?.address) return montar(d.address); }
  } catch { /* tenta o reserva */ }
  try {
    const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=default`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const p = (await r.json())?.features?.[0]?.properties as End | undefined;
      if (p) return montar({ suburb: p.district ?? p.locality, city: p.city, state: p.state, country: p.country, tourism: p.type === "house" ? undefined : p.name });
    }
  } catch { /* sem nome */ }
  return "";
}

/** Preenche o lugar de uma foto. Devolve true se precisou consultar o serviço (para espaçar as chamadas). */
export async function preencherLugar(sb: SupabaseClient, a: { id: string; lat: number; lng: number }): Promise<boolean> {
  const d = 0.005;
  const { data: vizinha } = await sb.from("drive_arquivos").select("lugar").neq("id", a.id).not("lugar", "is", null).neq("lugar", "")
    .gte("lat", a.lat - d).lte("lat", a.lat + d).gte("lng", a.lng - d).lte("lng", a.lng + d).limit(1).maybeSingle();
  const lugar = vizinha?.lugar ?? (await nomeDoLugar(a.lat, a.lng));
  await sb.from("drive_arquivos").update({ lugar }).eq("id", a.id);
  return !vizinha;
}
