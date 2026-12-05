import type { SupabaseClient } from "@supabase/supabase-js";
import { apagarObjeto, baixarObjeto, gravarObjeto, lerInicio, linkAssinado, tamanhoObjeto } from "./r2";
import { nomeSeguro } from "./comum";
import { analisarArquivo, iaSuporta } from "./ia";
import { preencherLugar } from "./lugar";

// Fotos que o Atalho do iPhone manda sozinho (ao chegar no Wi-Fi de casa ou ao carregar).
// O iPhone só faz o PUT do arquivo original direto no R2; o resto (data, GPS, miniatura — inclusive
// de HEIC —, IA e nome do lugar) é feito aqui, quando o envio termina.

export const PASTA_IPHONE = "iPhone";
const TIPOS: Record<string, string> = { heic: "image/heic", heif: "image/heif", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", mov: "video/quicktime", mp4: "video/mp4", m4v: "video/x-m4v", dng: "image/x-adobe-dng" };
export const tipoPeloNome = (nome: string) => TIPOS[nome.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

// tipo pelo conteúdo (o Atalho às vezes manda o nome sem extensão)
function farejar(b: Uint8Array): { mime: string; ext: string } | null {
  const txt = String.fromCharCode(...b.slice(4, 12));
  if (b[0] === 0xff && b[1] === 0xd8) return { mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50) return { mime: "image/png", ext: "png" };
  if (txt.startsWith("ftyp")) {
    const marca = txt.slice(4);
    if (/heic|heix|hevc|mif1|msf1|heim|heis/.test(marca)) return { mime: "image/heic", ext: "heic" };
    if (/avif/.test(marca)) return { mime: "image/avif", ext: "avif" };
    if (/qt/.test(marca)) return { mime: "video/quicktime", ext: "mov" };
    return { mime: "video/mp4", ext: "mp4" };
  }
  return null;
}

// O Atalhos manda a data por extenso ("4 de dez. de 2026 às 19:37") ou em ISO; entende os dois.
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function lerData(txt: string | null | undefined): string | null {
  if (!txt) return null;
  const t = txt.trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(t) && !isNaN(Date.parse(t))) return new Date(Date.parse(t)).toISOString();
  const m = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/(\d{1,2})\s+de\s+([a-z]{3})[a-z]*\.?\s+de\s+(\d{4})(?:[^\d]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const mes = MESES.indexOf(m[2]);
    if (mes >= 0) {
      const iso = `${m[3]}-${String(mes + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}T${(m[4] ?? "12").padStart(2, "0")}:${m[5] ?? "00"}:${m[6] ?? "00"}-03:00`;
      if (!isNaN(Date.parse(iso))) return new Date(Date.parse(iso)).toISOString();
    }
  }
  const d = new Date(t.replace(/\s+at\s+/i, " "));
  return isNaN(+d) ? null : d.toISOString();
}

/** Cópias da mesma foto (mesmo nome na pasta do iPhone): fica a primeira, as outras saem do R2 e do índice. */
export async function limparDuplicadas(sb: SupabaseClient) {
  const { data } = await sb.from("drive_arquivos").select("id,nome,chave,chave_mini,criado_em").like("chave", "%/iphone/%").order("criado_em").limit(5000);
  const vistos = new Set<string>(), sobram: { id: string; chave: string; chave_mini: string | null }[] = [];
  for (const a of data ?? []) { if (vistos.has(a.nome)) sobram.push(a); else vistos.add(a.nome); }
  for (const a of sobram) {
    await Promise.all([apagarObjeto(a.chave).catch(() => {}), a.chave_mini ? apagarObjeto(a.chave_mini).catch(() => {}) : null]);
    await sb.from("drive_arquivos").delete().eq("id", a.id);
  }
  return sobram.length;
}

async function pastaIphone(sb: SupabaseClient) {
  const { data } = await sb.from("drive_pastas").select("id").eq("nome", PASTA_IPHONE).is("pai_id", null).limit(1).maybeSingle();
  if (data) return data.id as string;
  const { data: nova, error } = await sb.from("drive_pastas").insert({ nome: PASTA_IPHONE, pai_id: null }).select("id").single();
  if (error) throw new Error(error.message);
  return nova.id as string;
}

/** A partir de quando o Atalho deve procurar fotos: 1 s depois da última recebida (ou ontem, na primeira vez). */
export async function desde(sb: SupabaseClient) {
  const { data } = await sb.from("drive_arquivos").select("tirada_em").like("chave", "%/iphone/%").not("tirada_em", "is", null).order("tirada_em", { ascending: false }).limit(1).maybeSingle();
  const t = data?.tirada_em ? Date.parse(data.tirada_em) + 1000 : Date.now() - 864e5;
  // horário de Brasília com o fuso explícito, que o Atalhos entende como data
  return new Date(t - 3 * 3600e3).toISOString().slice(0, 19) + "-03:00";
}

/** Reserva o arquivo e devolve o link para o iPhone subir o original (vale 1 h). */
export async function reservar(sb: SupabaseClient, uid: string, d: { nome: string; data?: string | null }) {
  const nome = d.nome.trim().slice(0, 200) || "foto.heic";
  const tirada = lerData(d.data);
  // a mesma foto de novo (nome igual, ex.: IMG_4124): sobrescreve o mesmo arquivo em vez de duplicar
  const base = nome.replace(/\.\w{2,5}$/, "");
  const { data: ja } = await sb.from("drive_arquivos").select("id,chave,tirada_em").like("chave", "%/iphone/%").or(`nome.eq.${JSON.stringify(nome)},nome.like.${JSON.stringify(base + ".%")}`).limit(1).maybeSingle();
  if (ja) {
    if (!ja.tirada_em && tirada) await sb.from("drive_arquivos").update({ tirada_em: tirada }).eq("id", ja.id);
    return linkAssinado(ja.chave, "PUT", 3600);
  }
  const id = crypto.randomUUID();
  const chave = `${uid}/iphone/${id}/${nomeSeguro(nome)}`;
  const { error } = await sb.from("drive_arquivos").insert({ id, nome, mime: tipoPeloNome(nome), tamanho: 0, pasta_id: await pastaIphone(sb), chave, tirada_em: tirada, status: "enviando" });
  if (error) throw new Error(error.message);
  return linkAssinado(chave, "PUT", 3600);
}

async function miniatura(buf: Uint8Array, mime: string): Promise<{ jpg: Uint8Array; largura: number; altura: number } | null> {
  const sharp = (await import("sharp")).default;
  try {
    if (/heic|heif/.test(mime)) {
      const decode = (await import("heic-decode")).default as (o: { buffer: Uint8Array }) => Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
      const img = await decode({ buffer: buf });
      const jpg = await sharp(Buffer.from(img.data.buffer), { raw: { width: img.width, height: img.height, channels: 4 } }).resize(1600, 1600, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
      return { jpg: new Uint8Array(jpg), largura: img.width, altura: img.height };
    }
    const meta = await sharp(buf).metadata();
    const jpg = await sharp(buf).rotate().resize(1600, 1600, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
    const virada = (meta.orientation ?? 1) >= 5;
    return { jpg: new Uint8Array(jpg), largura: (virada ? meta.height : meta.width) ?? 0, altura: (virada ? meta.width : meta.height) ?? 0 };
  } catch (e) {
    console.error("miniatura iphone:", e);
    return null;
  }
}

/** Termina os envios do iPhone que já chegaram ao R2. Devolve quantas fotos ficaram prontas. */
export async function finalizarIphone(sb: SupabaseClient, limiteMs = 50_000) {
  const inicio = Date.now();
  const { data } = await sb.from("drive_arquivos").select("id,nome,mime,chave,pasta_id,tirada_em,criado_em").eq("status", "enviando").like("chave", "%/iphone/%").order("criado_em").limit(60);
  const exifr = (await import("exifr")).default;
  let prontas = 0;
  for (const a of data ?? []) {
    if (Date.now() - inicio > limiteMs) break;
    try {
      const tam = await tamanhoObjeto(a.chave);
      if (tam == null || tam === 0) {
        if (Date.now() - Date.parse(a.criado_em) > 864e5) await sb.from("drive_arquivos").delete().eq("id", a.id); // envio que nunca chegou
        continue;
      }
      if (a.mime === "application/octet-stream") {
        const cab = await lerInicio(a.chave, 64);
        const t = cab ? farejar(cab) : null;
        if (t) {
          a.mime = t.mime;
          if (!/\.\w{2,5}$/.test(a.nome)) a.nome = `${a.nome}.${t.ext}`;
          await sb.from("drive_arquivos").update({ mime: a.mime, nome: a.nome }).eq("id", a.id);
        }
      }
      const ehImagem = a.mime.startsWith("image/");
      const buf = ehImagem && tam < 80 * 1024 * 1024 ? await baixarObjeto(a.chave) : null;
      const mudar: Record<string, unknown> = { status: "pronto", tamanho: tam };
      if (buf) {
        const [g, e] = await Promise.all([exifr.gps(buf).catch(() => null), exifr.parse(buf, { pick: ["DateTimeOriginal", "CreateDate"] }).catch(() => null)]);
        const ok = (v: unknown) => typeof v === "number" && isFinite(v) && v !== 0;
        if (ok(g?.latitude) && ok(g?.longitude)) { mudar.lat = g!.latitude; mudar.lng = g!.longitude; }
        const d = e?.DateTimeOriginal ?? e?.CreateDate;
        if (d instanceof Date && !isNaN(+d)) mudar.tirada_em = d.toISOString();
        const m = await miniatura(buf, a.mime);
        if (m) {
          const chaveMini = a.chave.replace(/[^/]+$/, "mini.jpg");
          await gravarObjeto(chaveMini, m.jpg, "image/jpeg");
          Object.assign(mudar, { chave_mini: chaveMini, largura: m.largura || null, altura: m.altura || null });
        }
      }
      let iaLigada = true;
      if (a.pasta_id) { const { data: p } = await sb.from("drive_pastas").select("ia_ativa").eq("id", a.pasta_id).maybeSingle(); iaLigada = p?.ia_ativa !== false; }
      const vaiPraIa = iaLigada && iaSuporta({ mime: a.mime, chave_mini: (mudar.chave_mini as string) ?? null, tamanho: tam });
      mudar.status_ia = vaiPraIa ? "pendente" : "desligada";
      await sb.from("drive_arquivos").update(mudar).eq("id", a.id);
      prontas++;
      if (mudar.lat != null) await preencherLugar(sb, { id: a.id, lat: mudar.lat as number, lng: mudar.lng as number }).catch(() => {});
      if (vaiPraIa) await analisarArquivo(sb, { id: a.id, nome: a.nome, mime: a.mime, chave: a.chave, chave_mini: mudar.chave_mini as string, tamanho: tam });
    } catch (e) {
      console.error("finalizar iphone", a.id, e);
    }
  }
  return prontas;
}
