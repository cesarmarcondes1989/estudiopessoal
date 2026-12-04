"use client";
import { cancelarEnvio, garantirPastas } from "@/app/(studio)/drive/actions";

// Upload direto do navegador para o R2: pede links assinados, sobe o arquivo (e uma miniatura
// JPEG das fotos, usada na grade e pela IA), lê a data/local da foto e avisa o servidor.

export type Progresso = { total: number; feitos: number; bytesTotal: number; bytesEnviados: number; atual: string | null; erros: string[]; motivo: string | null };
const IGNORAR = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\._.*)$/i;
const SIMULTANEOS = 3;

export async function miniatura(f: File): Promise<{ blob: Blob; largura: number; altura: number } | null> {
  if (!f.type.startsWith("image/") || f.size > 60 * 1024 * 1024) return null;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const esc = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    const r = blob ? { blob, largura: bmp.width, altura: bmp.height } : null;
    bmp.close();
    return r;
  } catch {
    return null; // formato que o navegador não abre (ex.: HEIC fora do Safari): sobe sem miniatura
  }
}

async function exif(f: File) {
  if (!f.type.startsWith("image/")) return {};
  try {
    const exifr = (await import("exifr")).default;
    // data e GPS em leituras separadas: com "pick", o exifr não calcula latitude/longitude
    const [e, g] = await Promise.all([
      exifr.parse(f, { pick: ["DateTimeOriginal", "CreateDate"] }).catch(() => null),
      exifr.gps(f).catch(() => null),
    ]);
    const d: Date | undefined = e?.DateTimeOriginal ?? e?.CreateDate;
    const ok = (v: unknown) => typeof v === "number" && isFinite(v) && v !== 0;
    return {
      tirada_em: d instanceof Date && !isNaN(+d) ? d.toISOString() : null,
      lat: ok(g?.latitude) && ok(g?.longitude) ? g!.latitude : null,
      lng: ok(g?.latitude) && ok(g?.longitude) ? g!.longitude : null,
    };
  } catch { return {}; }
}

export function put(url: string, corpo: Blob, tipo: string, aoAvancar: (n: number) => void) {
  return new Promise<void>((ok, falha) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", tipo || "application/octet-stream");
    x.upload.onprogress = (e) => aoAvancar(e.loaded);
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : falha(new Error(x.status === 403 ? "o R2 recusou a chave (confira R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY e a permissão do token)" : `R2 respondeu ${x.status}`)));
    x.onerror = () => falha(new Error("o R2 recusou a conexão: confira a regra de CORS do bucket"));
    x.send(corpo);
  });
}

export async function enviarArquivos(lista: File[], pastaAtual: string | null, aviso: (p: Progresso) => void) {
  const arquivos = lista.filter((f) => !IGNORAR.test(f.webkitRelativePath || f.name));
  const p: Progresso = { total: arquivos.length, feitos: 0, bytesTotal: arquivos.reduce((s, f) => s + f.size, 0), bytesEnviados: 0, atual: null, erros: [], motivo: null };
  const atualizar = () => aviso({ ...p, erros: [...p.erros] });
  atualizar();

  // pastas: "Viagem/2024/foto.jpg" cria Viagem e Viagem/2024 dentro da pasta atual
  const dirs = arquivos.map((f) => (f.webkitRelativePath || "").split("/").slice(0, -1).join("/"));
  const caminhos = [...new Set(dirs.flatMap((d) => d.split("/").map((_, i, a) => a.slice(0, i + 1).join("/"))).filter(Boolean))];
  const mapa = caminhos.length ? await garantirPastas(caminhos, pastaAtual) : { "": pastaAtual };

  const enviados = new Map<File, number>();
  let i = 0;
  async function trabalhador() {
    while (i < arquivos.length) {
      const k = i++, f = arquivos[k];
      p.atual = f.webkitRelativePath || f.name; atualizar();
      let reservado: string | null = null;
      try {
        const [mini, meta] = await Promise.all([miniatura(f), exif(f)]);
        const r = await fetch("/api/drive/upload", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ nome: f.name, mime: f.type || "application/octet-stream", tamanho: f.size, pasta_id: mapa[dirs[k]] ?? pastaAtual, com_mini: !!mini }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.erro);
        reservado = d.id;
        await put(d.url, f, f.type, (n) => { enviados.set(f, n); p.bytesEnviados = [...enviados.values()].reduce((s, x) => s + x, 0); atualizar(); });
        if (mini && d.url_mini) await put(d.url_mini, mini.blob, "image/jpeg", () => {});
        const c = await fetch("/api/drive/concluir", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: d.id, largura: mini?.largura ?? null, altura: mini?.altura ?? null, ...meta }),
        });
        if (!c.ok) throw new Error((await c.json().catch(() => ({}))).erro ?? "falhou ao concluir");
      } catch (e) {
        console.error("upload", f.name, e);
        p.erros.push(f.name);
        p.motivo ??= (e as Error).message;
        if (reservado) cancelarEnvio(reservado).catch(() => {});
      } finally {
        enviados.set(f, f.size);
        p.bytesEnviados = [...enviados.values()].reduce((s, x) => s + x, 0);
        p.feitos++; atualizar();
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SIMULTANEOS, arquivos.length) }, trabalhador));
  p.atual = null; atualizar();
}
