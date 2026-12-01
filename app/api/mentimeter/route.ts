// API do Mentimeter: mesma lógica do api/socket.js do repositório mentimeter.
// - Apresentador (create, host-cmd, extend-timer): exige o login do Studio.
// - Público (join, vote, react): sem login; grava com a service role, e o ao vivo
//   chega a todos pela tabela ment_eventos (Supabase Realtime).
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";

export const maxDuration = 30;

type Opcao = { id: string; text?: string; image?: string; isCorrect?: boolean };
type Pergunta = {
  id: string; text?: string; image?: string; type?: string; hasCorrectAnswer?: boolean;
  options: Opcao[]; minLabel?: string; maxLabel?: string; timeLimit: number; startTime?: number;
};
type Sessao = { id: string; user_id: string; code: string; title: string; questions: Pergunta[]; status: string; current_question: number };

let _admin: SupabaseClient | null = null;
function admin() {
  if (!_admin) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Configure SUPABASE_SERVICE_ROLE_KEY na Vercel para usar o Mentimeter.");
    _admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  }
  return _admin;
}

const json = (status: number, data: unknown) => NextResponse.json(data, { status });
const uuid = () => crypto.randomUUID();

// Apresentador: sessão do Studio (cookie) ou, se vier, o token Bearer das telas originais.
async function getUser(req: Request) {
  const token = (req.headers.get("authorization") || "").replace("Bearer ", "").trim();
  if (token) {
    const { data } = await admin().auth.getUser(token);
    if (data.user) return data.user;
  }
  const { data } = await (await supabaseServer()).auth.getUser();
  return data.user ?? null;
}

// ── helpers de banco (idênticos ao original) ─────────────────────
async function getSession(code: string): Promise<Sessao | null> {
  const { data } = await admin().from("ment_sessoes").select("*").eq("code", code)
    .in("status", ["lobby", "active", "results"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data as Sessao | null;
}
async function pushEvent(sessionId: string, type: string, data: unknown) {
  await admin().from("ment_eventos").insert({ session_id: sessionId, type, data });
}
async function getLeaderboard(sessionId: string) {
  const { data } = await admin().from("ment_participantes").select("id, name, score").eq("session_id", sessionId)
    .order("score", { ascending: false }).limit(10);
  return (data || []).map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, score: p.score }));
}
async function getVoteCounts(sessionId: string, questionId: string, options: Opcao[]) {
  const { data } = await admin().from("ment_votos").select("option_id").eq("session_id", sessionId).eq("question_id", questionId);
  const counts: Record<string, number> = {};
  options.forEach((o) => { counts[o.id] = 0; });
  (data || []).forEach((v) => { if (v.option_id && counts[v.option_id] !== undefined) counts[v.option_id]++; });
  return { counts, total: (data || []).length };
}
async function getTextAnswers(sessionId: string, questionId: string) {
  const { data } = await admin().from("ment_votos").select("text_answer").eq("session_id", sessionId).eq("question_id", questionId);
  return { words: (data || []).map((v) => v.text_answer).filter(Boolean), total: (data || []).length };
}
async function getScaleAnswers(sessionId: string, questionId: string) {
  const { data } = await admin().from("ment_votos").select("text_answer").eq("session_id", sessionId).eq("question_id", questionId);
  const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let sum = 0, count = 0;
  (data || []).forEach((v) => { const val = parseInt(v.text_answer); if (val >= 1 && val <= 5) { distribution[String(val)]++; sum += val; count++; } });
  return { distribution, avg: count > 0 ? (sum / count).toFixed(1) : null, total: (data || []).length };
}
function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}
async function generateUniqueCode() {
  for (let i = 0; i < 10; i++) {
    const code = generateCode();
    const { data } = await admin().from("ment_sessoes").select("id").eq("code", code).in("status", ["lobby", "active", "results"]).maybeSingle();
    if (!data) return code;
  }
  return generateCode();
}
function dadosPergunta(q: Pergunta, index: number, total: number, status?: string) {
  const qType = q.type || "multiple_choice";
  return {
    id: q.id, text: q.text, image: q.image, type: qType,
    hasCorrectAnswer: qType === "multiple_choice" ? q.hasCorrectAnswer : false,
    options: qType === "multiple_choice" ? q.options.map((o) => ({ id: o.id, text: o.text, image: o.image })) : [],
    minLabel: q.minLabel || null, maxLabel: q.maxLabel || null,
    timeLimit: q.timeLimit, startTime: q.startTime, index, total, ...(status ? { status } : {}),
  };
}

// ── ações ────────────────────────────────────────────────────────
async function create(req: Request) {
  const user = await getUser(req);
  if (!user) return json(401, { error: "Unauthorized" });
  const { title, questions, pollId, code: requestedCode } = await req.json();
  const code = requestedCode && /^[A-Z0-9]{4,8}$/.test(String(requestedCode).toUpperCase()) ? String(requestedCode).toUpperCase() : await generateUniqueCode();
  const processed = ((questions || []) as Pergunta[]).map((q) => ({ ...q, id: uuid(), options: (q.options || []).map((o) => ({ ...o, id: uuid() })) }));
  const { data: session, error } = await admin().from("ment_sessoes").insert({
    user_id: user.id, poll_id: pollId || null, code, title: String(title || "Enquete").trim(), questions: processed, status: "lobby", current_question: -1,
  }).select().single();
  if (error) return json(500, { error: error.message });
  return json(200, { code, sessionId: session.id, title: session.title, questionCount: processed.length, questions: processed });
}

async function hostCmd(req: Request) {
  const user = await getUser(req);
  if (!user) return json(401, { error: "Unauthorized" });
  const { code, action } = await req.json();
  const session = await getSession(String(code || "").toUpperCase());
  if (!session) return json(404, { error: "not_found" });
  if (session.user_id !== user.id) return json(403, { error: "Unauthorized" });
  const db = admin();

  if (action === "start-question") {
    const nextQ = session.current_question + 1;
    if (nextQ >= session.questions.length) {
      const leaderboard = await getLeaderboard(session.id);
      await db.from("ment_sessoes").update({ status: "finished", ended_at: new Date().toISOString(), current_question: nextQ }).eq("id", session.id);
      await pushEvent(session.id, "session:finished", { leaderboard });
      return json(200, { ok: true, finished: true, leaderboard });
    }
    const questions = session.questions.map((q, i) => (i === nextQ ? { ...q, startTime: Date.now() } : q));
    await db.from("ment_sessoes").update({ status: "active", current_question: nextQ, questions }).eq("id", session.id);
    const qData = dadosPergunta(questions[nextQ], nextQ, questions.length);
    await pushEvent(session.id, "question:started", { question: qData });
    return json(200, { ok: true, question: qData, isLast: nextQ === questions.length - 1 });
  }

  if (action === "show-results") {
    if (session.status !== "active") return json(400, { error: "No active question" });
    const q = session.questions[session.current_question];
    const qType = q.type || "multiple_choice";
    const leaderboard = await getLeaderboard(session.id);
    const isLast = session.current_question === session.questions.length - 1;
    let resultsData;
    if (qType === "word_cloud") {
      const { words, total: totalVotes } = await getTextAnswers(session.id, q.id);
      resultsData = { questionId: q.id, words, totalVotes, leaderboard, isLast };
    } else if (qType === "scale") {
      const { distribution, avg, total: totalVotes } = await getScaleAnswers(session.id, q.id);
      resultsData = { questionId: q.id, distribution, avg, totalVotes, leaderboard, isLast };
    } else {
      const { counts: voteCounts, total: totalVotes } = await getVoteCounts(session.id, q.id, q.options);
      const correctOptionId = q.hasCorrectAnswer ? q.options.find((o) => o.isCorrect)?.id : null;
      resultsData = { questionId: q.id, voteCounts, correctOptionId, leaderboard, totalVotes, isLast };
    }
    await db.from("ment_sessoes").update({ status: "results" }).eq("id", session.id);
    await pushEvent(session.id, "question:results", resultsData);
    return json(200, { ok: true, ...resultsData });
  }

  if (action === "end-session") {
    const leaderboard = await getLeaderboard(session.id);
    await db.from("ment_sessoes").update({ status: "finished", ended_at: new Date().toISOString() }).eq("id", session.id);
    await pushEvent(session.id, "session:finished", { leaderboard });
    return json(200, { ok: true, leaderboard });
  }
  return json(400, { error: "Unknown action" });
}

async function join(req: Request) {
  const { code, name } = await req.json();
  const nome = String(name || "").trim().slice(0, 40);
  if (!nome) return json(400, { error: "Digite seu nome." });
  const upperCode = String(code || "").toUpperCase();
  const session = await getSession(upperCode);
  if (!session) return json(404, { error: "not_found" });
  const { data: participant, error } = await admin().from("ment_participantes").insert({ session_id: session.id, name: nome }).select().single();
  if (error) return json(500, { error: "Erro ao entrar." });
  await pushEvent(session.id, "session:participant-joined", { participant: { id: participant.id, name: participant.name } });
  const q = session.current_question >= 0 ? session.questions[session.current_question] : null;
  return json(200, {
    participantId: participant.id, sessionId: session.id, title: session.title, status: session.status, code: upperCode,
    currentQuestion: q ? dadosPergunta(q, session.current_question, session.questions.length, session.status) : null,
    serverTime: Date.now(),
  });
}

async function vote(req: Request) {
  const { code, participantId, questionId, optionId, textAnswer } = await req.json();
  const session = await getSession(String(code || "").toUpperCase());
  if (!session) return json(404, { error: "not_found" });
  const db = admin();
  const { data: participant } = await db.from("ment_participantes").select("id, score").eq("id", participantId).eq("session_id", session.id).maybeSingle();
  if (!participant) return json(403, { error: "Participante não encontrado." });
  const q = session.questions[session.current_question];
  if (!q || q.id !== questionId || session.status !== "active") return json(400, { error: "Voto não aceito." });

  const timeTaken = Date.now() - (q.startTime ?? Date.now());
  const timeLimitMs = q.timeLimit * 1000;
  const qType = q.type || "multiple_choice";
  let isCorrect = false, points = 0;
  const voteData: Record<string, unknown> = { session_id: session.id, participant_id: participantId, question_id: questionId, time_taken_ms: timeTaken };
  if (qType === "word_cloud" || qType === "scale") {
    isCorrect = true;
    points = Math.round(500 * Math.max(0, 1 - timeTaken / timeLimitMs)) + 100;
    voteData.option_id = null;
    voteData.text_answer = String(textAnswer || "").slice(0, 100);
  } else {
    const selectedOpt = q.options.find((o) => o.id === optionId);
    if (!q.hasCorrectAnswer) { isCorrect = true; points = Math.round(500 * Math.max(0, 1 - timeTaken / timeLimitMs)) + 100; }
    else { isCorrect = selectedOpt?.isCorrect === true; if (isCorrect) points = Math.round(900 * Math.max(0, 1 - timeTaken / timeLimitMs)) + 100; }
    voteData.option_id = optionId;
    voteData.text_answer = null;
  }
  voteData.points = points;
  voteData.is_correct = isCorrect;

  const { error: voteErr } = await db.from("ment_votos").insert(voteData);
  if (voteErr) return voteErr.code === "23505" ? json(409, { error: "Já votou." }) : json(400, { error: voteErr.message });
  await db.from("ment_participantes").update({ score: participant.score + points }).eq("id", participantId);
  const { count: totalParticipants } = await db.from("ment_participantes").select("id", { count: "exact", head: true }).eq("session_id", session.id);

  let eventData;
  if (qType === "word_cloud") {
    const { words, total: totalVotes } = await getTextAnswers(session.id, questionId);
    eventData = { questionId, words, totalVotes, totalParticipants: totalParticipants || 0 };
  } else if (qType === "scale") {
    const { distribution, avg, total: totalVotes } = await getScaleAnswers(session.id, questionId);
    eventData = { questionId, distribution, avg, totalVotes, totalParticipants: totalParticipants || 0 };
  } else {
    const { counts: voteCounts, total: totalVotes } = await getVoteCounts(session.id, questionId, q.options);
    eventData = { questionId, voteCounts, totalVotes, totalParticipants: totalParticipants || 0 };
  }
  await pushEvent(session.id, "question:vote-update", eventData);
  return json(200, { ok: true, points, isCorrect, timeTaken });
}

async function react(req: Request) {
  const { code, emoji } = await req.json();
  if (!["🔥", "❤️", "💡", "😕"].includes(emoji)) return json(400, { error: "Invalid emoji" });
  const session = await getSession(String(code || "").toUpperCase());
  if (!session) return json(404, { error: "not_found" });
  await pushEvent(session.id, "reaction", { emoji });
  return json(200, { ok: true });
}

async function extendTimer(req: Request) {
  const user = await getUser(req);
  if (!user) return json(401, { error: "Unauthorized" });
  const { code } = await req.json();
  const session = await getSession(String(code || "").toUpperCase());
  if (!session) return json(404, { error: "not_found" });
  if (session.user_id !== user.id) return json(403, { error: "Unauthorized" });
  if (session.status !== "active") return json(400, { error: "No active question" });
  const qi = session.current_question;
  const questions = session.questions.map((q, i) => (i === qi ? { ...q, startTime: (q.startTime ?? Date.now()) + 10000 } : q));
  await admin().from("ment_sessoes").update({ questions }).eq("id", session.id);
  const q = questions[qi];
  await pushEvent(session.id, "timer:extended", { questionId: q.id, newStartTime: q.startTime, timeLimit: q.timeLimit });
  return json(200, { ok: true, newStartTime: q.startTime });
}

const ACOES: Record<string, (req: Request) => Promise<NextResponse>> = {
  create, "host-cmd": hostCmd, join, vote, react, "extend-timer": extendTimer,
};

export async function POST(req: Request) {
  const acao = ACOES[new URL(req.url).searchParams.get("action") || ""];
  if (!acao) return json(404, { error: "Not found" });
  try {
    return await acao(req);
  } catch (e) {
    console.error("mentimeter:", e instanceof Error ? e.message : e);
    return json(400, { error: e instanceof Error ? e.message : "Bad request" });
  }
}
