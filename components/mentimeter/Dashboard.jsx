'use client';
import { useState, useEffect } from 'react';
import { useNavigate } from '@/lib/mentimeter/router';
import { supabase } from '@/lib/mentimeter/supabase';
import { useAuth } from '@/lib/mentimeter/auth';

export default function Dashboard() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [polls, setPolls] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState(null);
  const [sessionDetails, setSessionDetails] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [launching, setLaunching] = useState(null);
  const [launchError, setLaunchError] = useState('');
  const [deletingPoll, setDeletingPoll] = useState(null);

  useEffect(() => { loadData(); }, [user]);

  async function loadData() {
    if (!user) return;
    setLoading(true);
    const [{ data: pollsData }, { data: sessionsData }] = await Promise.all([
      supabase.from('ment_enquetes').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }),
      supabase.from('ment_sessoes').select('id, poll_id, code, title, status, started_at, ended_at, current_question, questions').eq('user_id', user.id).order('created_at', { ascending: false })
    ]);
    setPolls(pollsData || []);
    setSessions(sessionsData || []);
    setLoading(false);
  }

  async function handleLaunch(poll, keepCode) {
    setLaunching(poll.id);
    setLaunchError('');
    try {
      const { data: { session: authSession } } = await supabase.auth.getSession();
      const body = { title: poll.title, questions: poll.questions, pollId: poll.id };
      if (keepCode && poll.last_code) body.code = poll.last_code;

      const res = await fetch('/api/mentimeter?action=create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authSession.access_token}` },
        body: JSON.stringify(body)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Erro ${res.status}`);

      // Save last_code back to poll
      await supabase.from('ment_enquetes').update({ last_code: json.code }).eq('id', poll.id);

      navigate(`/host/${json.code}`, { state: { title: json.title, questionCount: json.questionCount, questions: json.questions, sessionId: json.sessionId } });
    } catch (e) {
      setLaunchError(e.message || 'Erro ao lançar.');
      setLaunching(null);
    }
  }

  async function handleDuplicatePoll(poll) {
    const { data: newPoll } = await supabase.from('ment_enquetes').insert({
      user_id: user.id,
      title: poll.title + ' (cópia)',
      questions: poll.questions
    }).select('*').single();
    if (newPoll) setPolls(prev => [newPoll, ...prev]);
  }

  async function handleDeletePoll(pollId) {
    if (!confirm('Excluir esta enquete e todo o histórico de sessões?')) return;
    setDeletingPoll(pollId);
    await supabase.from('ment_enquetes').delete().eq('id', pollId);
    setPolls(prev => prev.filter(p => p.id !== pollId));
    setSessions(prev => prev.filter(s => s.poll_id !== pollId));
    setDeletingPoll(null);
  }

  async function openSessionDetail(session) {
    setSelectedSession(session);
    setDetailLoading(true);
    setSessionDetails(null);

    const [{ data: participants }, { data: votes }] = await Promise.all([
      supabase.from('ment_participantes').select('id, name, score, answers').eq('session_id', session.id).order('score', { ascending: false }),
      supabase.from('ment_votos').select('participant_id, question_id, option_id, points, is_correct, time_taken_ms').eq('session_id', session.id)
    ]);

    setSessionDetails({ participants: participants || [], votes: votes || [] });
    setDetailLoading(false);
  }

  function exportCSV(session) {
    if (!sessionDetails) return;
    const { participants, votes } = sessionDetails;
    const questions = session.questions || [];
    const header = ['Participante', 'Pontuação', ...questions.map(q => q.text || `Pergunta ${q.index + 1}`)];
    const rows = participants.map(p => {
      const row = [p.name, p.score];
      questions.forEach(q => {
        const vote = votes.find(v => v.participant_id === p.id && v.question_id === q.id);
        let answer = '-';
        if (vote) {
          const qType = q.type || 'multiple_choice';
          if (qType === 'word_cloud' || qType === 'scale') {
            answer = vote.text_answer || '-';
          } else {
            answer = q.options?.find(o => o.id === vote.option_id)?.text || '-';
          }
        }
        row.push(answer);
      });
      return row;
    });
    const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `sessao-${session.code}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  const pollSessions = (pollId) => sessions.filter(s => s.poll_id === pollId);

  if (loading) {
    return (
      <div className="page center">
        <div className="pulse-dot" style={{ margin: 'auto' }} />
      </div>
    );
  }

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <div className="dashboard-logo">🎯 PollLive</div>
        <div className="dashboard-nav">
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/create')}>+ Nova Enquete</button>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/')}>🏠</button>
          <button className="btn btn-ghost btn-sm" onClick={signOut}>Sair</button>
        </div>
      </div>

      <div className="dashboard-content">
        <h1 className="dashboard-title">Minhas Enquetes</h1>

        {launchError && <div className="error-banner" style={{ marginBottom: 16 }}>{launchError}</div>}

        {polls.length === 0 ? (
          <div className="empty-state">
            <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
            <h2>Nenhuma enquete ainda</h2>
            <p className="text-muted">Crie sua primeira enquete e compartilhe ao vivo</p>
            <button className="btn btn-primary btn-lg" style={{ marginTop: 20 }} onClick={() => navigate('/create')}>
              + Criar primeira enquete
            </button>
          </div>
        ) : (
          <div className="poll-grid">
            {polls.map(poll => {
              const history = pollSessions(poll.id);
              const isLaunching = launching === poll.id;
              return (
                <div key={poll.id} className="poll-card">
                  <div className="poll-card-header">
                    <div className="poll-card-title">{poll.title}</div>
                    <div className="poll-card-meta">
                      {(poll.questions || []).length} pergunta{poll.questions?.length !== 1 ? 's' : ''} · {new Date(poll.created_at).toLocaleDateString('pt-BR')}
                    </div>
                  </div>

                  <div className="poll-card-actions">
                    {poll.last_code ? (
                      <>
                        <button className="btn btn-primary btn-sm" onClick={() => handleLaunch(poll, true)} disabled={!!launching} title={`Reusar código ${poll.last_code}`}>
                          {isLaunching ? '⏳' : `▶ ${poll.last_code}`}
                        </button>
                        <button className="btn btn-outline btn-sm" onClick={() => handleLaunch(poll, false)} disabled={!!launching}>
                          ▶ Novo
                        </button>
                      </>
                    ) : (
                      <button className="btn btn-primary btn-sm" onClick={() => handleLaunch(poll, false)} disabled={!!launching}>
                        {isLaunching ? '⏳' : '▶ Lançar'}
                      </button>
                    )}
                    <button className="btn btn-outline btn-sm" onClick={() => navigate('/create', { state: { loadedPoll: poll } })}>✏ Editar</button>
                    <button className="btn btn-ghost btn-sm" title="Duplicar enquete" onClick={() => handleDuplicatePoll(poll)}>⧉</button>
                    <button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={() => handleDeletePoll(poll.id)} disabled={deletingPoll === poll.id}>🗑</button>
                  </div>

                  {history.length > 0 && (
                    <div className="poll-history">
                      <div className="poll-history-label">Histórico ({history.length} sessão{history.length !== 1 ? 'ões' : ''})</div>
                      {history.slice(0, 5).map(s => (
                        <button key={s.id} className="history-row" onClick={() => openSessionDetail(s)}>
                          <span className={`session-status-dot status-${s.status}`} />
                          <span className="history-code">{s.code}</span>
                          <span className="history-date">{new Date(s.started_at).toLocaleDateString('pt-BR')}</span>
                          <span className="history-questions">{s.current_question + 1}/{(s.questions || []).length} pergunta{s.questions?.length !== 1 ? 's' : ''}</span>
                          <span className="history-chevron">›</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Session detail modal */}
      {selectedSession && (
        <div className="modal-overlay" onClick={() => setSelectedSession(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 700 }}>{selectedSession.title}</h2>
                <p className="text-muted" style={{ fontSize: 13 }}>
                  Sessão {selectedSession.code} · {new Date(selectedSession.started_at).toLocaleString('pt-BR')}
                </p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelectedSession(null)}>✕</button>
            </div>

            {detailLoading ? (
              <div style={{ textAlign: 'center', padding: 32 }}><div className="pulse-dot" style={{ margin: 'auto' }} /></div>
            ) : sessionDetails && (
              <>
                <div className="modal-stats">
                  <div className="stat-chip">👥 {sessionDetails.participants.length} participantes</div>
                  <div className="stat-chip">🗳 {sessionDetails.votes.length} votos</div>
                  <div className={`stat-chip status-chip-${selectedSession.status}`}>
                    {selectedSession.status === 'finished' ? '✓ Concluída' : '● Em andamento'}
                  </div>
                </div>

                <div className="modal-section">
                  <div className="modal-section-title">🏆 Classificação</div>
                  <div className="lb-mini-list">
                    {sessionDetails.participants.slice(0, 10).map((p, i) => (
                      <div key={p.id} className="lb-mini-row">
                        <span className="lb-mini-rank">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</span>
                        <span className="lb-mini-name">{p.name}</span>
                        <span className="lb-mini-score">{p.score} pts</span>
                      </div>
                    ))}
                    {sessionDetails.participants.length === 0 && <p className="text-muted" style={{ padding: 8 }}>Sem participantes</p>}
                  </div>
                </div>

                <div className="modal-section">
                  <div className="modal-section-title">📊 Perguntas</div>
                  {(selectedSession.questions || []).map((q, qi) => {
                    const qType = q.type || 'multiple_choice';
                    const qVotes = sessionDetails.votes.filter(v => v.question_id === q.id);
                    const total = qVotes.length || 1;
                    return (
                      <div key={q.id} className="question-summary">
                        <div className="question-summary-text">
                          {qi + 1}. {q.text}
                          {qType !== 'multiple_choice' && (
                            <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--text-dim)', fontWeight: 400 }}>
                              {qType === 'word_cloud' ? '☁️ nuvem' : '📊 escala'}
                            </span>
                          )}
                        </div>
                        {qType === 'multiple_choice' && (q.options || []).map(opt => {
                          const cnt = qVotes.filter(v => v.option_id === opt.id).length;
                          const pct = Math.round((cnt / total) * 100);
                          const isCorrect = q.hasCorrectAnswer && opt.isCorrect;
                          return (
                            <div key={opt.id} className={`qsummary-bar ${isCorrect ? 'correct' : ''}`}>
                              <div className="qsummary-fill" style={{ width: `${pct}%` }} />
                              <span className="qsummary-label">{opt.text}</span>
                              <span className="qsummary-pct">{cnt} ({pct}%)</span>
                            </div>
                          );
                        })}
                        {qType === 'word_cloud' && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                            {qVotes.length === 0
                              ? <span className="text-muted">Sem respostas</span>
                              : qVotes.map((v, i) => (
                                  <span key={i} style={{ background: 'var(--surface2)', borderRadius: 12, padding: '2px 10px', fontSize: 13 }}>
                                    {v.text_answer}
                                  </span>
                                ))
                            }
                          </div>
                        )}
                        {qType === 'scale' && (() => {
                          const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
                          qVotes.forEach(v => { const n = parseInt(v.text_answer); if (n >= 1 && n <= 5) dist[n]++; });
                          const maxCnt = Math.max(...Object.values(dist), 1);
                          const avg = qVotes.length > 0
                            ? (qVotes.reduce((s, v) => s + (parseInt(v.text_answer) || 0), 0) / qVotes.length).toFixed(1)
                            : null;
                          return (
                            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {[1,2,3,4,5].map(v => {
                                const cnt = dist[v];
                                const pct = Math.round((cnt / maxCnt) * 100);
                                return (
                                  <div key={v} className="qsummary-bar">
                                    <div className="qsummary-fill" style={{ width: `${pct}%` }} />
                                    <span className="qsummary-label">{v}</span>
                                    <span className="qsummary-pct">{cnt}</span>
                                  </div>
                                );
                              })}
                              {avg && <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>Média: {avg}</div>}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>

                <button className="btn btn-outline btn-full" onClick={() => exportCSV(selectedSession)}>
                  ⬇ Exportar CSV
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
