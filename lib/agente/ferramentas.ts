import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AlteracaoTarefa, CAMPOS_TAREFA_BASE, DadosTarefa, hojeSP, normalizar } from "@/lib/tarefas";
import { mesesDeLiberdade } from "@/lib/liberdade";
import { indicadores } from "@/lib/patrimonio";
import { stageLabel } from "@/lib/vagas/constants";

// Ferramentas do agente supervisor.
// - "ver_*" são os especialistas de cada módulo: leem os dados com o login do usuário (RLS).
// - "propor_*" não mudam nada: gravam uma proposta que só vale depois do seu "Aplicar".

export type Contexto = { supabase: SupabaseClient; conversaId: string | null; origem: "chat" | "briefing" | "rotina" };
type Ferramenta = { def: Anthropic.Beta.BetaTool; rodar: (input: unknown, ctx: Contexto) => Promise<unknown> };

const semEntrada = { type: "object" as const, properties: {}, additionalProperties: false };
const n = (v: unknown) => (v == null ? null : Number(v));
const mesISO = (d: Date) => d.toISOString().slice(0, 7) + "-01";

// ── Especialistas (leitura) ──

const verTarefas: Ferramenta = {
  def: {
    name: "ver_tarefas",
    description: "Lista as tarefas do César: abertas (com prazo, prioridade, detalhamento e checklist) e as concluídas nos últimos 14 dias. Use antes de propor criar, mudar ou concluir tarefas, para pegar o id certo e não duplicar.",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const desde = new Date(Date.now() - 14 * 864e5).toISOString();
    const { data, error } = await supabase.from("tarefas").select(CAMPOS_TAREFA_BASE + ",criado_em,concluida_em")
      .or(`concluida.eq.false,concluida_em.gte.${desde}`).order("prazo", { ascending: true, nullsFirst: false }).limit(150);
    if (error) throw new Error(error.message);
    const hoje = hojeSP();
    return {
      hoje,
      tarefas: (data ?? []).map((r) => {
        const t = normalizar(r as unknown as Record<string, unknown>);
        return {
          id: t.id, titulo: t.titulo, modulo: t.modulo, prioridade: t.prioridade ? "alta" : "normal",
          prazo: t.prazo, hora: t.hora?.slice(0, 5) ?? null, atrasada: !t.concluida && !!t.prazo && t.prazo < hoje,
          concluida: t.concluida, detalhamento: t.notas ? t.notas.slice(0, 600) : null,
          checklist: t.subtarefas.length ? `${t.subtarefas.filter((s) => s.feita).length}/${t.subtarefas.length}: ` + t.subtarefas.map((s) => (s.feita ? "[x] " : "[ ] ") + s.texto).join("; ") : null,
        };
      }),
    };
  },
};

const verPatrimonio: Ferramenta = {
  def: {
    name: "ver_patrimonio",
    description: "Resumo do patrimônio: total, líquido e fixo do último mês fechado, variação no mês e em 12 meses, meta do ano e quanto falta, meses de liberdade (com o líquido rendendo a Selic menos IR), contas sem saldo atualizado e indicadores (Selic, dólar).",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const [cfg, hist, contas, saldos, metas, ind] = await Promise.all([
      supabase.from("pat_config").select("custo_mensal,meta_valor,meta_ano").maybeSingle(),
      supabase.from("pat_historico").select("mes,liquido,fixo").order("mes", { ascending: false }).limit(13),
      supabase.from("pat_contas").select("id,nome,dono,tipo").eq("ativa", true),
      supabase.from("pat_saldos").select("conta_id,mes").order("mes", { ascending: false }).limit(500),
      supabase.from("pat_metas").select("ano,meta,realizado").order("ano"),
      indicadores(),
    ]);
    const h = (hist.data ?? []).map((x) => ({ mes: x.mes as string, liquido: Number(x.liquido), fixo: Number(x.fixo) }));
    if (!h.length) return { aviso: "Patrimônio ainda sem histórico. O César precisa importar a planilha em Patrimônio → Configurar." };
    const tot = (x: { liquido: number; fixo: number }) => x.liquido + x.fixo;
    const custo = n(cfg.data?.custo_mensal) ?? 18000, meta = n(cfg.data?.meta_valor) ?? 2500000;
    const ultimoSaldo = new Map<number, string>();
    for (const s of saldos.data ?? []) if (!ultimoSaldo.has(s.conta_id)) ultimoSaldo.set(s.conta_id, s.mes);
    const mesCorrente = mesISO(new Date());
    const lib = mesesDeLiberdade(h[0].liquido, custo, ind.selic);
    return {
      ultimo_mes_fechado: h[0].mes,
      total: tot(h[0]), liquido: h[0].liquido, fixo: h[0].fixo,
      variacao_no_mes: h[1] ? tot(h[0]) - tot(h[1]) : null,
      variacao_12_meses: h[12] ? tot(h[0]) - tot(h[12]) : null,
      meta: { valor: meta, ano: cfg.data?.meta_ano ?? null, falta: Math.max(0, meta - tot(h[0])) },
      metas_por_ano: metas.data ?? [],
      custo_de_vida_mensal: custo,
      meses_de_liberdade: lib.meses === null ? "para sempre (o rendimento cobre o custo)" : lib.meses, meses_sem_rendimento: lib.parado,
      mes_corrente_fechado: h[0].mes >= mesCorrente,
      contas_sem_saldo_no_ultimo_mes: (contas.data ?? []).filter((c) => (ultimoSaldo.get(c.id) ?? "") < h[0].mes).map((c) => c.nome),
      indicadores: ind,
    };
  },
};

const verVagas: Ferramenta = {
  def: {
    name: "ver_vagas",
    description: "Quadro de candidaturas do módulo Vagas: cada vaga com empresa, etapa, aderência (match), dias parada na etapa e o último evento.",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const { data, error } = await supabase.from("vaga_candidaturas")
      .select("id,stage,custom_stage,updated_at,vaga_vagas(title,company,city,mode,match),vaga_eventos(stage,event_date,note)")
      .order("updated_at", { ascending: false }).limit(60);
    if (error) throw new Error(error.message);
    const agora = Date.now();
    return {
      candidaturas: (data ?? []).map((c) => {
        const v = (Array.isArray(c.vaga_vagas) ? c.vaga_vagas[0] : c.vaga_vagas) as { title: string; company: string; city: string | null; mode: string | null; match: number | null } | null;
        const evs = ((c.vaga_eventos ?? []) as { stage: string; event_date: string; note: string | null }[]).sort((a, b) => b.event_date.localeCompare(a.event_date));
        return {
          vaga: v?.title, empresa: v?.company, cidade: v?.city, modelo: v?.mode, match: v?.match,
          etapa: stageLabel(c.stage, c.custom_stage), dias_sem_mudanca: Math.floor((agora - new Date(c.updated_at).getTime()) / 864e5),
          ultimo_evento: evs[0] ? `${evs[0].event_date}: ${stageLabel(evs[0].stage)}${evs[0].note ? " — " + evs[0].note.slice(0, 200) : ""}` : null,
        };
      }),
    };
  },
};

const verCriacao: Ferramenta = {
  def: {
    name: "ver_criacao",
    description: "O que está sendo criado com IA: vídeos (status, tema, nota, custo), imagens e modelos 3D recentes, e quanto foi gasto em dólares no mês.",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const inicioMes = mesISO(new Date());
    const [vid, img, m3d] = await Promise.all([
      supabase.from("midia_videos").select("theme,status,stage,final_score,cost_usd,error,created_at").order("created_at", { ascending: false }).limit(15),
      supabase.from("midia_imagens").select("prompt,status,cost_usd,created_at").order("created_at", { ascending: false }).limit(15),
      supabase.from("midia_modelos3d").select("prompt,provider,status,cost_usd,created_at").order("created_at", { ascending: false }).limit(15),
    ]);
    const gasto = [...(vid.data ?? []), ...(img.data ?? []), ...(m3d.data ?? [])]
      .filter((x) => x.created_at >= inicioMes).reduce((s, x) => s + Number(x.cost_usd ?? 0), 0);
    return {
      gasto_no_mes_usd: Math.round(gasto * 100) / 100,
      videos: (vid.data ?? []).map((v) => ({ tema: v.theme, status: v.status, etapa: v.stage, nota: v.final_score, custo_usd: Number(v.cost_usd), erro: v.error?.slice(0, 200) ?? null, criado: v.created_at.slice(0, 10) })),
      imagens: (img.data ?? []).map((v) => ({ prompt: v.prompt.slice(0, 120), status: v.status, criado: v.created_at.slice(0, 10) })),
      modelos_3d: (m3d.data ?? []).map((v) => ({ prompt: v.prompt?.slice(0, 120) ?? "(foto)", onde: v.provider, status: v.status, criado: v.created_at.slice(0, 10) })),
    };
  },
};

const verMentimeter: Ferramenta = {
  def: {
    name: "ver_mentimeter",
    description: "Apresentações do Mentimeter: enquetes criadas (título, nº de perguntas, última edição) e sessões ao vivo recentes.",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const [enq, ses] = await Promise.all([
      supabase.from("ment_enquetes").select("title,questions,updated_at").order("updated_at", { ascending: false }).limit(20),
      supabase.from("ment_sessoes").select("title,code,status,started_at").order("created_at", { ascending: false }).limit(10),
    ]);
    return {
      enquetes: (enq.data ?? []).map((e) => ({ titulo: e.title, perguntas: Array.isArray(e.questions) ? e.questions.length : 0, editada: e.updated_at.slice(0, 10) })),
      sessoes: (ses.data ?? []).map((s) => ({ titulo: s.title, status: s.status, inicio: s.started_at?.slice(0, 10) ?? null })),
    };
  },
};

const verAnotacoes: Ferramenta = {
  def: {
    name: "ver_anotacoes",
    description: "Últimas anotações feitas na captura rápida (texto original e para qual módulo foram).",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const { data } = await supabase.from("capturas").select("texto,destino,criado_em").order("criado_em", { ascending: false }).limit(20);
    return { anotacoes: (data ?? []).map((c) => ({ texto: c.texto, modulo: c.destino, dia: c.criado_em.slice(0, 10) })) };
  },
};

const verDrive: Ferramenta = {
  def: {
    name: "ver_drive",
    description: "Drive do César: documentos com vencimento (apólices, contratos, boletos) nos próximos 60 dias ou vencidos, quanto espaço usa e, se você passar 'busca', os arquivos que combinam (nome, descrição feita pela IA, etiquetas, pessoas).",
    input_schema: { type: "object", properties: { busca: { type: "string", description: "palavras para procurar (opcional)" } } },
  },
  async rodar(input, { supabase }) {
    const busca = typeof (input as { busca?: unknown })?.busca === "string" ? (input as { busca: string }).busca.trim() : "";
    const limite = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
    const [venc, uso, achados] = await Promise.all([
      supabase.from("drive_arquivos").select("nome,doc_tipo,vencimento,descricao").is("lixeira_em", null).not("vencimento", "is", null).lte("vencimento", limite).order("vencimento").limit(30),
      supabase.from("drive_uso").select("arquivos,bytes").maybeSingle(),
      busca ? supabase.from("drive_arquivos").select("nome,mime,descricao,tags,pessoas,doc_tipo,tirada_em").is("lixeira_em", null)
        .textSearch("busca", busca.normalize("NFD").replace(/[\u0300-\u036f]/g, ""), { config: "portuguese", type: "websearch" }).limit(20) : Promise.resolve({ data: null }),
    ]);
    return {
      vencimentos: (venc.data ?? []).map((d) => ({ arquivo: d.nome, tipo: d.doc_tipo, vence: d.vencimento, resumo: d.descricao?.slice(0, 200) ?? null })),
      uso: uso.data ? { arquivos: uso.data.arquivos, gb: Math.round((Number(uso.data.bytes) / 1024 ** 3) * 100) / 100 } : null,
      resultados: achados.data ?? undefined,
    };
  },
};

const verFilmes: Ferramenta = {
  def: {
    name: "ver_filmes",
    description: "Filmes do César: vídeos montados com as fotos do Drive e os pedais do Strava (pedido, título, quantas fotos, duração, se o MP4 já foi gerado). Para um filme novo, sugira que ele peça na tela Filmes.",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const { data, error } = await supabase.from("filme_projetos").select("pedido,formato,roteiro,status,arquivo_id,criado_em").order("criado_em", { ascending: false }).limit(15);
    if (error) return { aviso: "Módulo Filmes ainda sem tabela (migração 0015)." };
    return {
      filmes: (data ?? []).map((f) => {
        const r = f.roteiro as { titulo?: string; cenas?: { tipo: string; segundos: number }[] } | null;
        return { pedido: f.pedido, titulo: r?.titulo ?? null, formato: f.formato, status: f.status, fotos: r?.cenas?.filter((c) => c.tipo === "foto").length ?? 0,
          segundos: r?.cenas ? Math.round(5 + r.cenas.reduce((t, c) => t + c.segundos, 0)) : null, mp4_no_drive: !!f.arquivo_id, criado_em: f.criado_em.slice(0, 10) };
      }),
    };
  },
};

const verSaude: Ferramenta = {
  def: {
    name: "ver_saude",
    description: "Saúde do César (ele tem asma): refeições, crises/sintomas e remédios dos últimos 14 dias, clima e qualidade do ar, sono do Apple Watch (horas, fases, nota de qualidade 0-100 com motivos e resumo da semana), e os 'suspeitos' (alimentos e condições do ar que mais aparecem antes das crises). Não dê diagnóstico; sugira levar os achados ao médico.",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const d14 = new Date(Date.now() - 14 * 864e5).toISOString(), d120 = new Date(Date.now() - 120 * 864e5).toISOString();
    const [ref, sint, rem, amb, sono, trn] = await Promise.all([
      supabase.from("saude_refeicoes").select("quando,descricao,categorias").gte("quando", d120).order("quando", { ascending: false }).limit(1000),
      supabase.from("saude_sintomas").select("quando,tipo,intensidade,usou_remedio,notas").gte("quando", d120).order("quando", { ascending: false }).limit(500),
      supabase.from("saude_remedios").select("quando,nome,dose").gte("quando", d14).order("quando", { ascending: false }).limit(100),
      supabase.from("saude_ambiente").select("dia,temp_min,temp_max,umidade,pm25").gte("dia", d120.slice(0, 10)).order("dia", { ascending: false }),
      supabase.from("saude_sono").select("*").gte("dia", d14.slice(0, 10)).order("dia", { ascending: false }),
      supabase.from("atv_atividades").select("inicio,trimp,zonas_s").gte("inicio", d120).limit(2000),
    ]);
    const num = (a: Record<string, unknown>) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === "string" && k !== "dia" && !isNaN(Number(v)) ? Number(v) : v]));
    const { cruzar } = await import("@/lib/saude/cruzamento");
    const s = cruzar((ref.data ?? []) as never, (sint.data ?? []) as never, (amb.data ?? []).map(num) as never, undefined, (trn.data ?? []).map((x) => ({ ...x, trimp: x.trimp == null ? null : Number(x.trimp) })));
    return {
      refeicoes_14d: (ref.data ?? []).filter((r) => r.quando >= d14).map((r) => ({ quando: r.quando, o_que: r.descricao, categorias: r.categorias })),
      sintomas_14d: (sint.data ?? []).filter((r) => r.quando >= d14),
      remedios_14d: rem.data ?? [],
      ambiente_7d: (amb.data ?? []).slice(0, 7),
      sono_14d: await (async () => {
        const { avaliarNoite, resumoSono } = await import("@/lib/saude/qualidade");
        const noites = (sono.data ?? []).map((z) => ({ ...z, horas: z.horas == null ? null : Number(z.horas) }));
        return { resumo: resumoSono(noites), noites: noites.map((n) => { const a = avaliarNoite(n); return { dia: n.dia, horas: n.horas, profundo_min: n.profundo_min, rem_min: n.rem_min, acordado_min: n.acordado_min, deitou: n.deitou, acordou: n.acordou, spo2: n.spo2_media, nota: a?.nota, qualidade: a?.rotulo, motivos: a?.motivos }; }) };
      })(),
      suspeitos: [...s.alimentos, ...s.ambiente].map((x) => ({ o_que: x.nome, crise_em: `${x.comSintoma}/${x.vezes}`, vezes_mais_que_o_normal: Math.round(x.vezesMais * 10) / 10, confianca: x.confianca })),
      base: { refeicoes: s.refeicoes, crises: s.crises, dias_com_ar: s.dias },
    };
  },
};

const verAtividades: Ferramenta = {
  def: {
    name: "ver_atividades",
    description: "Treinos e pedais do César (Strava, com cinta cardíaca): forma (condicionamento, fadiga, equilíbrio), horas e km por semana, tempo por zona de FC em 28 dias, últimas atividades com FC/potência/carga/zonas, recordes, zonas de FC e o plano da semana sugerido. Use para falar de treino, recuperação, e cruzar com Saúde (asma) e com a agenda.",
    input_schema: semEntrada,
  },
  async rodar(_i, { supabase }) {
    const { data: con } = await supabase.from("atv_conexao").select("*").maybeSingle();
    if (!con) return { aviso: "Strava ainda não conectado (módulo Atividades)." };
    if (con.compartilhar_agente === false) return { aviso: "O César desligou o compartilhamento das Atividades com o agente." };
    const { forma, zonas, planoSemana, FC_MAX_PADRAO } = await import("@/lib/atividades/calc");
    const [{ data: cfg }, { data: atvs }, { data: crises }] = await Promise.all([
      supabase.from("saude_config").select("fc_max").maybeSingle(),
      supabase.from("atv_atividades").select("nome,tipo,inicio,distancia_m,tempo_mov_s,elevacao_m,fc_media,fc_max,potencia_norm,trimp,zonas_s").gte("inicio", new Date(Date.now() - 200 * 864e5).toISOString()).order("inicio", { ascending: false }).limit(2000),
      supabase.from("saude_sintomas").select("quando").eq("tipo", "asma").gte("quando", new Date(Date.now() - 3 * 864e5).toISOString()).limit(1),
    ]);
    const fcMax = cfg?.fc_max ?? FC_MAX_PADRAO;
    const lista = (atvs ?? []).map((a) => ({ ...a, trimp: a.trimp == null ? null : Number(a.trimp) }));
    const f = forma(lista);
    const semanas = Array.from({ length: 8 }, (_, i) => {
      const fim = Date.now() - i * 7 * 864e5, ini = fim - 7 * 864e5;
      const da = lista.filter((a) => { const x = new Date(a.inicio).getTime(); return x > ini && x <= fim; });
      return { semana: i === 0 ? "últimos 7 dias" : `há ${i} semana(s)`, treinos: da.length, km: Math.round(da.reduce((s, a) => s + Number(a.distancia_m), 0) / 100) / 10, horas: Math.round(da.reduce((s, a) => s + a.tempo_mov_s, 0) / 360) / 10 };
    });
    const z = [0, 0, 0, 0, 0];
    lista.filter((a) => new Date(a.inicio).getTime() > Date.now() - 28 * 864e5 && a.zonas_s).forEach((a) => (a.zonas_s as number[]).forEach((s, i) => (z[i] += s)));
    const horas4 = semanas.slice(0, 4).reduce((s, w) => s + w.horas, 0) / 4;
    return {
      fc_max: fcMax, zonas: zonas(fcMax).map((x) => `Z${x.n} ${x.nome}: ${x.de}-${x.ate} bpm`),
      forma: { condicionamento: f.condicionamento, fadiga: f.fadiga, equilibrio: f.equilibrio, estado: f.estado.rotulo },
      semanas, minutos_por_zona_28d: z.map((s) => Math.round(s / 60)),
      ultimas: lista.slice(0, 10).map((a) => ({ nome: a.nome, tipo: a.tipo, dia: a.inicio.slice(0, 10), km: Math.round(Number(a.distancia_m) / 100) / 10, min: Math.round(a.tempo_mov_s / 60), subida_m: Math.round(Number(a.elevacao_m)), fc_media: a.fc_media, fc_max: a.fc_max, watts_norm: a.potencia_norm, carga: a.trimp, min_por_zona: (a.zonas_s as number[] | null)?.map((s) => Math.round(s / 60)) ?? null })),
      plano_da_semana: planoSemana({ horasSemana: horas4, equilibrio: f.equilibrio, fcMax, criseRecente: (crises ?? []).length > 0, frio: false }).map((t) => `${t.dia}: ${t.titulo} (${t.minutos} min) — ${t.detalhe}`),
      ultima_sincronizacao: con.ultima_sync,
    };
  },
};

// ── Propostas (nada muda até o César aprovar) ──

const camposTarefa = {
  titulo: { type: "string", description: "Título curto, começando por verbo" },
  notas: { type: "string", description: "Detalhamento: contexto, links, critério de pronto" },
  prazo: { type: "string", description: "Data para finalizar, aaaa-mm-dd" },
  hora: { type: "string", description: "HH:MM (só com prazo)" },
  prioridade: { type: "integer", enum: [0, 1], description: "1 = alta" },
  modulo: { type: "string", enum: ["Tarefas", "Patrimônio", "Vagas", "Mentimeter", "Vídeos", "Imagens", "Modelos 3D", "PDF"] },
  subtarefas: { type: "array", items: { type: "object", properties: { texto: { type: "string" }, feita: { type: "boolean" } }, required: ["texto", "feita"] }, description: "Checklist de etapas" },
};
const motivo = { type: "string", description: "Uma frase: por que você está propondo isso" };

async function gravarProposta(ctx: Contexto, acao: string, resumo: string, motivoTxt: string | undefined, dados: unknown, tarefaId: number | null) {
  const { data, error } = await ctx.supabase.from("ag_propostas")
    .insert({ acao, resumo, motivo: motivoTxt ?? null, dados, origem: ctx.origem, conversa_id: ctx.conversaId, tarefa_id: tarefaId }).select("id").single();
  if (error) throw new Error(error.message);
  return { proposta: data.id, status: "aguardando o César aprovar na tela" };
}

const proporCriar: Ferramenta = {
  def: {
    name: "propor_criar_tarefa",
    description: "Propõe uma tarefa nova. Não cria nada: aparece como proposta para o César aprovar. Inclua detalhamento e, quando fizer sentido, data para finalizar e checklist.",
    input_schema: {
      type: "object",
      properties: { ...camposTarefa, motivo, tarefa_id: { type: "integer", description: "Se esta tarefa nova destrava uma tarefa existente parada, o id dela" } },
      required: ["titulo", "motivo"],
    },
  },
  async rodar(input, ctx) {
    const { motivo: m, tarefa_id, ...resto } = input as { motivo?: string; tarefa_id?: number } & Record<string, unknown>;
    const d = DadosTarefa.parse(resto);
    return gravarProposta(ctx, "criar_tarefa", `Criar tarefa: ${d.titulo}${d.prazo ? ` (até ${d.prazo})` : ""}`, m, d, Number.isInteger(tarefa_id) ? Number(tarefa_id) : null);
  },
};

const proporAtualizar: Ferramenta = {
  def: {
    name: "propor_atualizar_tarefa",
    description: "Propõe mudar uma tarefa existente (novo prazo, detalhamento, checklist, prioridade…). Envie só os campos que mudam. O checklist enviado substitui o atual inteiro.",
    input_schema: {
      type: "object",
      properties: { id: { type: "integer", description: "id da tarefa (de ver_tarefas)" }, alteracoes: { type: "object", properties: camposTarefa }, motivo },
      required: ["id", "alteracoes", "motivo"],
    },
  },
  async rodar(input, ctx) {
    const i = z.object({ id: z.number().int(), alteracoes: AlteracaoTarefa, motivo: z.string().optional() }).parse(input);
    const { data } = await ctx.supabase.from("tarefas").select("titulo").eq("id", i.id).maybeSingle();
    if (!data) throw new Error(`Tarefa ${i.id} não existe.`);
    const o = Object.keys(i.alteracoes).map((k) => ({ titulo: "título", notas: "detalhamento", prazo: "prazo", hora: "hora", prioridade: "prioridade", modulo: "módulo", subtarefas: "checklist" })[k] ?? k);
    return gravarProposta(ctx, "atualizar_tarefa", `Mudar ${o.join(", ")} de “${data.titulo}”${i.alteracoes.prazo ? ` → ${i.alteracoes.prazo}` : ""}`, i.motivo, { id: i.id, alteracoes: i.alteracoes }, i.id);
  },
};

const proporConcluir: Ferramenta = {
  def: {
    name: "propor_concluir_tarefa",
    description: "Propõe marcar uma tarefa como concluída (quando há sinal claro de que já foi feita).",
    input_schema: { type: "object", properties: { id: { type: "integer" }, motivo }, required: ["id", "motivo"] },
  },
  async rodar(input, ctx) {
    const i = z.object({ id: z.number().int(), motivo: z.string().optional() }).parse(input);
    const { data } = await ctx.supabase.from("tarefas").select("titulo").eq("id", i.id).maybeSingle();
    if (!data) throw new Error(`Tarefa ${i.id} não existe.`);
    return gravarProposta(ctx, "concluir_tarefa", `Concluir “${data.titulo}”`, i.motivo, { id: i.id }, i.id);
  },
};

export const FERRAMENTAS = [verTarefas, verPatrimonio, verVagas, verCriacao, verMentimeter, verAnotacoes, verDrive, verFilmes, verSaude, verAtividades, proporCriar, proporAtualizar, proporConcluir];
