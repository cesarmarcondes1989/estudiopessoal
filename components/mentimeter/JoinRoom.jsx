'use client';
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from '@/lib/mentimeter/router';
import { supabase } from '@/lib/mentimeter/supabase';

function buildWordFreq(words) {
  const freq = {};
  (words || []).forEach(w => {
    const key = (w || '').toLowerCase().trim();
    if (key) freq[key] = (freq[key] || 0) + 1;
  });
  return Object.entries(freq).map(([word, count]) => ({ word, count }));
}

function WordCloudDisplay({ words }) {
  if (!words || words.length === 0)
    return <p className="text-muted" style={{ textAlign: 'center', padding: 20 }}>Nenhuma resposta</p>;

  const entries = buildWordFreq(words);
  const maxCount = Math.max(...entries.map(e => e.count));
  const minCount = Math.min(...entries.map(e => e.count));

  return (
    <div className="wc-display">
      {entries.map(({ word, count }, i) => {
        const ratio = maxCount === minCount ? 0.5 : (count - minCount) / (maxCount - minCount);
        const fontSize = Math.round(14 + ratio * 22);
        const rot = ((i * 37 + 13) % 17 - 8) * 1.1;
        return (
          <span key={word} className="wc-word" title={`${count}×`}
            style={{ fontSize, transform: `rotate(${rot}deg)`, opacity: 0.7 + ratio * 0.3 }}>
            {word}
          </span>
        );
      })}
    </div>
  );
}

function Confetti() {
  const items = useRef(null);
  if (!items.current) {
    const colors = ['#8b5cf6', '#06b6d4', '#f59e0b', '#ec4899', '#22c55e'];
    items.current = Array.from({ length: 80 }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      delay: Math.random() * 3,
      dur: 2 + Math.random() * 2,
      color: colors[i % colors.length],
      size: 6 + Math.random() * 8,
    }));
  }
  return (
    <div className="confetti-container" aria-hidden="true">
      {items.current.map(p => (
        <div key={p.id} className="confetti-particle"
          style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`,
            background: p.color, width: p.size, height: p.size }} />
      ))}
    </div>
  );
}

const REACTIONS = ['🔥', '❤️', '💡', '😕'];
function ReactionBar({ sessionCode }) {
  const [cooldown, setCooldown] = useState('');
  async function send(emoji) {
    if (cooldown) return;
    setCooldown(emoji);
    try {
      await fetch('/api/mentimeter?action=react', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sessionCode, emoji })
      });
    } catch {}
    setTimeout(() => setCooldown(''), 1500);
  }
  return (
    <div className="reaction-bar">
      {REACTIONS.map(e => (
        <button key={e} className={`reaction-btn${cooldown === e ? ' sent' : ''}`}
          onClick={() => send(e)} disabled={!!cooldown}>{e}</button>
      ))}
    </div>
  );
}

function WordCloudInput({ onSubmit, disabled }) {
  const [word, setWord] = useState('');
  return (
    <div className="text-question-area">
      <p className="text-question-hint">Digite sua resposta:</p>
      <input type="text" value={word} onChange={e => setWord(e.target.value.slice(0, 60))}
        placeholder="Escreva aqui..." className="input word-input" disabled={disabled} autoFocus
        onKeyDown={e => { if (e.key === 'Enter' && word.trim() && !disabled) onSubmit(word.trim()); }} />
      <button className="btn btn-primary btn-full btn-lg" style={{ marginTop: 12 }}
        onClick={() => { if (word.trim()) onSubmit(word.trim()); }}
        disabled={!word.trim() || disabled}>
        Enviar →
      </button>
    </div>
  );
}

function ScaleInput({ onSubmit, disabled, minLabel, maxLabel }) {
  const [selected, setSelected] = useState(null);
  return (
    <div className="text-question-area">
      <div className="scale-end-labels"><span>{minLabel || '1'}</span><span>{maxLabel || '5'}</span></div>
      <div className="scale-buttons">
        {[1, 2, 3, 4, 5].map(v => (
          <button key={v} className={`scale-btn${selected === v ? ' selected' : ''}`}
            onClick={() => { if (!disabled && selected === null) { setSelected(v); onSubmit(String(v)); } }}
            disabled={disabled || selected !== null}>{v}</button>
        ))}
      </div>
      {minLabel && maxLabel && (
        <div className="scale-end-labels" style={{ marginTop: 6, fontSize: 12, color: 'var(--text-dim)' }}>
          <span>{minLabel}</span><span>{maxLabel}</span>
        </div>
      )}
    </div>
  );
}

export default function JoinRoom() {
  const { code: urlCode } = useParams();
  const navigate = useNavigate();

  const [phase, setPhase] = useState('join');
  const [name, setName] = useState('');
  const [code, setCode] = useState(urlCode || '');
  const [sessionTitle, setSessionTitle] = useState('');
  const [error, setError] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);

  const [question, setQuestion] = useState(null);
  const [selectedOption, setSelectedOption] = useState(null);
  const [voteResult, setVoteResult] = useState(null);
  const [results, setResults] = useState(null);
  const [totalScore, setTotalScore] = useState(0);
  const [myRank, setMyRank] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [timeLeft, setTimeLeft] = useState(0);

  const timerRef          = useRef(null);
  const myIdRef           = useRef(null);
  const sessionCodeRef    = useRef('');
  const sessionIdRef      = useRef('');
  const selectedRef       = useRef(null);
  const clockSkewRef      = useRef(0);
  const channelRef        = useRef(null);
  const reconnectTimerRef = useRef(null);

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  function serverNow() { return Date.now() - clockSkewRef.current; }

  function startTimer(durationMs) {
    clearInterval(timerRef.current);
    if (durationMs <= 0) {
      setTimeLeft(0);
      setVoteResult(v => v || { points: 0, isCorrect: false, timeTaken: null, timeout: true });
      setPhase('voted');
      return;
    }
    const endTime = Date.now() + durationMs;
    timerRef.current = setInterval(() => {
      const rem = Math.ceil((endTime - Date.now()) / 1000);
      if (rem <= 0) {
        setTimeLeft(0);
        clearInterval(timerRef.current);
        setPhase(p => {
          if (p === 'question') {
            setVoteResult(v => v || { points: 0, isCorrect: false, timeTaken: null, timeout: true });
            return 'voted';
          }
          return p;
        });
      } else {
        setTimeLeft(rem);
      }
    }, 200);
  }

  function processEvent({ type, data }) {
    switch (type) {
      case 'question:started': {
        const q = data.question;
        setQuestion(q);
        setSelectedOption(null);
        selectedRef.current = null;
        setVoteResult(null);
        setResults(null);
        clearInterval(timerRef.current);
        const elapsed = serverNow() - q.startTime;
        const remaining = Math.max(0, q.timeLimit * 1000 - elapsed);
        setTimeLeft(Math.ceil(remaining / 1000));
        setPhase('question');
        startTimer(remaining);
        break;
      }
      case 'question:results': {
        const { voteCounts, correctOptionId, leaderboard: lb, words, distribution, avg } = data;
        setResults({ voteCounts, correctOptionId, words, distribution, avg });
        setLeaderboard(lb || []);
        const myEntry = (lb || []).find(e => e.id === myIdRef.current);
        if (myEntry) { setMyRank(myEntry.rank); setTotalScore(myEntry.score); }
        setPhase('results');
        clearInterval(timerRef.current);
        break;
      }
      case 'session:finished': {
        const lb = data.leaderboard || [];
        setLeaderboard(lb);
        const myEntry = lb.find(e => e.id === myIdRef.current);
        if (myEntry) { setMyRank(myEntry.rank); setTotalScore(myEntry.score); }
        setPhase('finished');
        clearInterval(timerRef.current);
        if (channelRef.current) supabase.removeChannel(channelRef.current);
        break;
      }
      case 'timer:extended': {
        const elapsed = serverNow() - data.newStartTime;
        const remaining = Math.max(0, data.timeLimit * 1000 - elapsed);
        if (remaining > 0) {
          setTimeLeft(Math.ceil(remaining / 1000));
          startTimer(remaining);
        }
        break;
      }
      default: break;
    }
  }

  function subscribeRealtime(sessionId) {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    clearTimeout(reconnectTimerRef.current);

    const ch = supabase
      .channel(`participant-${sessionId}-${Date.now()}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'ment_eventos',
        filter: `session_id=eq.${sessionId}`
      }, ({ new: row }) => {
        if (row.created_at) clockSkewRef.current = Date.now() - new Date(row.created_at).getTime();
        processEvent({ type: row.type, data: row.data });
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          setIsReconnecting(false);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setIsReconnecting(true);
          reconnectTimerRef.current = setTimeout(() => subscribeRealtime(sessionId), 3000);
        }
      });
    channelRef.current = ch;
  }

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      clearTimeout(reconnectTimerRef.current);
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, []);

  async function handleJoin(e) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanName || cleanCode.length < 4) return;

    setError('');
    setIsJoining(true);

    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        const res = await fetch(`/api/mentimeter?action=join&_=${Date.now()}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleanCode, name: cleanName })
        });
        const data = await res.json();

        if (res.ok) {
          myIdRef.current = data.participantId;
          sessionIdRef.current = data.sessionId;
          sessionCodeRef.current = data.code;
          if (data.serverTime) clockSkewRef.current = Date.now() - data.serverTime;

          setSessionTitle(data.title || cleanCode);
          setIsJoining(false);

          subscribeRealtime(data.sessionId);

          if (data.currentQuestion) {
            const cq = data.currentQuestion;
            const elapsed = serverNow() - cq.startTime;
            const remaining = Math.max(0, cq.timeLimit * 1000 - elapsed);
            if (cq.status === 'active' && remaining > 1000) {
              setQuestion(cq);
              setSelectedOption(null);
              selectedRef.current = null;
              setTimeLeft(Math.ceil(remaining / 1000));
              setPhase('question');
              startTimer(remaining);
            } else {
              setPhase('lobby');
            }
          } else {
            setPhase('lobby');
          }
          return;
        }

        if (data.error === 'not_found') {
          if (attempt < 29) await sleep(400);
          continue;
        }
        if (res.status === 410) {
          if (attempt < 8) { await sleep(400); continue; }
          setError('Sessão já encerrada.');
          setIsJoining(false);
          return;
        }
        setError(data.error || 'Erro ao entrar na sala.');
        setIsJoining(false);
        return;
      } catch {
        if (attempt < 29) await sleep(400);
      }
    }

    setError('Sala não encontrada. Verifique o código e tente novamente.');
    setIsJoining(false);
  }

  async function submitVote(body) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const res = await fetch('/api/mentimeter?action=vote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: sessionCodeRef.current, participantId: myIdRef.current, ...body })
        });
        const data = await res.json();
        if (res.ok || res.status === 409) {
          setVoteResult({ points: data.points || 0, isCorrect: data.isCorrect ?? true, timeTaken: data.timeTaken || null });
          setTotalScore(s => s + (data.points || 0));
          setPhase('voted');
          clearInterval(timerRef.current);
          return;
        }
        if (data.error === 'not_found' && attempt < 4) { await sleep(1000); continue; }
        break;
      } catch {
        if (attempt < 4) await sleep(1000);
      }
    }
    setVoteResult({ points: 0, isCorrect: false, timeTaken: null, timeout: true });
    setPhase('voted');
    clearInterval(timerRef.current);
  }

  async function handleVote(optionId) {
    if (selectedRef.current || phase !== 'question' || !question) return;
    selectedRef.current = optionId;
    setSelectedOption(optionId);
    await submitVote({ questionId: question.id, optionId });
  }

  async function handleVoteText(textAnswer) {
    if (selectedRef.current || phase !== 'question' || !question) return;
    selectedRef.current = textAnswer;
    setSelectedOption(textAnswer);
    await submitVote({ questionId: question.id, textAnswer });
  }

  const reconnectBanner = isReconnecting
    ? <div className="reconnect-banner">⟳ Reconectando...</div>
    : null;

  /* ── JOIN ── */
  if (phase === 'join') {
    return (
      <div className="page center" style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(139,92,246,0.12) 0%, transparent 70%), var(--bg)' }}>
        <div className="card" style={{ maxWidth: 380, width: '100%' }}>
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{ fontSize: 40, marginBottom: 8 }}>🎯</div>
            <h1 className="title">Entrar na Sala</h1>
          </div>
          {error && <div className="error-msg">{error}</div>}
          <form onSubmit={handleJoin} className="form">
            <div className="form-group">
              <label>Código da Sala</label>
              <input type="text" value={code}
                onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="Ex: ABC123" maxLength={6} className="input input-code"
                autoFocus={!urlCode} autoComplete="off" />
            </div>
            <div className="form-group">
              <label>Seu apelido</label>
              <input type="text" value={name}
                onChange={e => setName(e.target.value.slice(0, 20))}
                placeholder="Como quer ser chamado?" className="input"
                autoFocus={!!urlCode} autoComplete="off" />
            </div>
            <button type="submit" className="btn btn-primary btn-full btn-lg"
              disabled={!name.trim() || code.trim().length < 4 || isJoining}>
              {isJoining ? '⏳ Conectando...' : 'Entrar →'}
            </button>
          </form>
          <div style={{ textAlign: 'center', marginTop: 16 }}>
            <button className="btn-link" onClick={() => navigate('/')}>← Voltar ao início</button>
          </div>
        </div>
      </div>
    );
  }

  /* ── LOBBY ── */
  if (phase === 'lobby') {
    return (
      <div className="page center">
        {reconnectBanner}
        <div className="card text-center" style={{ maxWidth: 360, width: '100%' }}>
          <div className="pulse-dot" />
          <h2 className="title">{sessionTitle || 'Sala de Espera'}</h2>
          <p className="text-muted">Aguardando a primeira pergunta...</p>
          <div className="room-code-sm">Sala: <strong style={{ color: 'var(--purple-l)' }}>{sessionCodeRef.current || code}</strong></div>
          <div className="name-badge">{name}</div>
          <div className="score-display">
            <span className="score-num">{totalScore}</span>
            <span className="score-label">pontos</span>
          </div>
        </div>
      </div>
    );
  }

  /* ── QUESTION ── */
  if (phase === 'question' && question) {
    const qType = question.type || 'multiple_choice';
    return (
      <div className="page" style={{ padding: 0, background: 'var(--bg2)', minHeight: '100svh', overflowY: 'auto' }}>
        {reconnectBanner}
        <div className="question-header">
          <span className="progress-text">{question.index + 1}/{question.total}</span>
          <div className={`timer ${timeLeft <= 5 ? 'timer-urgent' : ''}`}>{timeLeft}</div>
          <div className="score-badge">{totalScore} pts</div>
        </div>
        <div className="question-body">
          {question.image && (
            <div className="question-image-container">
              <img src={question.image} alt="" className="question-image" />
            </div>
          )}
          <h2 className="question-text">{question.text}</h2>
        </div>

        {qType === 'multiple_choice' && (
          <div className={`options-grid options-${question.options.length}`}>
            {question.options.map((opt, i) => (
              <button key={opt.id}
                className={`option-btn option-color-${i}${selectedOption === opt.id ? ' selected' : ''}`}
                onClick={() => handleVote(opt.id)}
                disabled={!!selectedOption}>
                {opt.image && <img src={opt.image} alt="" className="option-img" />}
                <span className="option-text">{opt.text || `Opção ${i + 1}`}</span>
              </button>
            ))}
          </div>
        )}

        {qType === 'word_cloud' && (
          <WordCloudInput onSubmit={handleVoteText} disabled={!!selectedOption} />
        )}

        {qType === 'scale' && (
          <ScaleInput onSubmit={handleVoteText} disabled={!!selectedOption}
            minLabel={question.minLabel} maxLabel={question.maxLabel} />
        )}
      </div>
    );
  }

  /* ── VOTED ── */
  if (phase === 'voted') {
    const qType = question?.type || 'multiple_choice';
    return (
      <div className="page center" style={{ background: 'var(--bg)', flexDirection: 'column', gap: 16 }}>
        {reconnectBanner}
        <div className="card vote-result text-center" style={{ maxWidth: 340, width: '100%' }}>
          {voteResult?.timeout ? (
            <>
              <div className="result-icon timeout">⏰</div>
              <h2 style={{ fontSize: 24, fontWeight: 800, margin: '12px 0 6px' }}>Tempo esgotado!</h2>
              <p className="text-muted">Você não respondeu a tempo</p>
              <div className="points-earned" style={{ color: 'var(--text-dim)' }}>+0</div>
            </>
          ) : voteResult?.isCorrect ? (
            <>
              <div className="result-icon correct">✓</div>
              <h2 style={{ fontSize: 24, fontWeight: 800, margin: '12px 0 6px' }}>
                {qType !== 'multiple_choice' || !question?.hasCorrectAnswer ? 'Respondido!' : 'Correto!'}
              </h2>
              {qType === 'word_cloud' && selectedOption && (
                <p className="text-muted" style={{ marginBottom: 4 }}>"{selectedOption}"</p>
              )}
              {qType === 'scale' && selectedOption && (
                <p className="text-muted" style={{ marginBottom: 4 }}>Você respondeu: {selectedOption}</p>
              )}
              <div className="points-earned">+{voteResult.points}</div>
              {voteResult.timeTaken && (
                <p className="text-muted">Respondido em {(voteResult.timeTaken / 1000).toFixed(1)}s</p>
              )}
            </>
          ) : (
            <>
              <div className="result-icon wrong">✗</div>
              <h2 style={{ fontSize: 24, fontWeight: 800, margin: '12px 0 6px' }}>Incorreto</h2>
              <p className="text-muted">Não foi dessa vez...</p>
              <div className="points-earned" style={{ color: 'var(--text-dim)' }}>+0</div>
            </>
          )}
          <div className="total-score">Total: <strong style={{ color: 'var(--yellow)' }}>{totalScore} pontos</strong></div>
          <p className="waiting-text">Aguardando resultados...</p>
        </div>
        <ReactionBar sessionCode={sessionCodeRef.current} />
      </div>
    );
  }

  /* ── RESULTS ── */
  if (phase === 'results' && results && question) {
    const qType = question.type || 'multiple_choice';
    return (
      <div className="page" style={{ background: 'var(--bg)', paddingBottom: 80 }}>
        {reconnectBanner}
        <h2 className="results-title">Resultados</h2>

        {qType === 'multiple_choice' && (() => {
          const maxV = Math.max(...(question.options || []).map(o => results.voteCounts?.[o.id] || 0), 1);
          return (
            <div className="results-options">
              {(question.options || []).map((opt, i) => {
                const votes = results.voteCounts?.[opt.id] || 0;
                const pct = Math.round((votes / maxV) * 100);
                const isCorrect = results.correctOptionId && opt.id === results.correctOptionId;
                const isMyVote = opt.id === selectedOption;
                return (
                  <div key={opt.id} className={`result-bar${isCorrect ? ' correct' : ''}`}>
                    <div className="result-bar-fill" style={{ width: `${pct}%` }} />
                    <div className="result-bar-content">
                      {opt.image && <img src={opt.image} alt="" className="result-option-img" />}
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opt.text}</span>
                      {isCorrect && <span className="correct-badge">✓</span>}
                      {isMyVote && !isCorrect && <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 4 }}>← você</span>}
                      {isMyVote && isCorrect && <span style={{ fontSize: 11, color: 'var(--green)', marginLeft: 4 }}>← você ✓</span>}
                    </div>
                    <span className="result-votes">{votes}</span>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {qType === 'word_cloud' && <WordCloudDisplay words={results.words} />}

        {qType === 'scale' && (() => {
          const dist = results.distribution || {};
          const maxCnt = Math.max(...Object.values(dist).map(Number), 1);
          return (
            <div className="scale-results-display">
              {[1, 2, 3, 4, 5].map(v => {
                const cnt = dist[String(v)] || 0;
                const pct = Math.round((cnt / maxCnt) * 100);
                return (
                  <div key={v} className="scale-result-row">
                    <span className="scale-result-label">{v}</span>
                    <div className="scale-result-track">
                      <div className="scale-result-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="scale-result-count">{cnt}</span>
                  </div>
                );
              })}
              {results.avg && <div className="scale-avg-display">Média: {results.avg}</div>}
            </div>
          );
        })()}

        <div className="mini-leaderboard">
          <h3>🏆 Placar atual</h3>
          {leaderboard.slice(0, 5).map(entry => (
            <div key={entry.id || entry.name}
              className={`lb-row${entry.id === myIdRef.current ? ' lb-me' : ''}`}
              style={{ animationDelay: `${entry.rank * 0.08}s` }}>
              <span className="lb-rank">{entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`}</span>
              <span className="lb-name">{entry.name}</span>
              <span className="lb-score">{entry.score}</span>
            </div>
          ))}
          {myRank > 5 && (
            <div className="my-rank-highlight">
              <span className="lb-rank">#{myRank}</span>
              <span className="lb-name">{name} <span style={{ opacity: 0.6, fontSize: 12 }}>(você)</span></span>
              <span className="lb-score">{totalScore}</span>
            </div>
          )}
        </div>
        <div className="my-score-bar">
          <span>🎯 Sua pontuação: <strong>{totalScore}</strong></span>
          {myRank && <span style={{ color: 'var(--purple-l)' }}>#{myRank}</span>}
        </div>
        <ReactionBar sessionCode={sessionCodeRef.current} />
        <p className="waiting-text" style={{ textAlign: 'center' }}>Aguardando próxima pergunta...</p>
      </div>
    );
  }

  /* ── FINISHED ── */
  if (phase === 'finished') {
    return (
      <div className="page center" style={{ background: 'radial-gradient(ellipse at 50% 20%, rgba(245,158,11,0.1) 0%, transparent 60%), var(--bg)', position: 'relative', overflow: 'hidden' }}>
        <Confetti />
        <div className="card text-center" style={{ maxWidth: 440, width: '100%', position: 'relative', zIndex: 1 }}>
          <div className="trophy">🏆</div>
          <h1 style={{ fontSize: 28, fontWeight: 900, marginBottom: 4 }}>Fim do Jogo!</h1>
          {myRank && (
            <p style={{ color: 'var(--yellow)', fontWeight: 700, fontSize: 18, marginBottom: 4 }}>
              Você ficou em {myRank === 1 ? '1º lugar! 🥇' : myRank === 2 ? '2º lugar! 🥈' : myRank === 3 ? '3º lugar! 🥉' : `${myRank}º lugar`}
            </p>
          )}
          <p className="text-muted" style={{ marginBottom: 20 }}>
            Pontuação final: <strong style={{ color: 'var(--yellow)' }}>{totalScore} pts</strong>
          </p>
          <div className="final-leaderboard">
            {leaderboard.map(entry => (
              <div key={entry.id || entry.name}
                className={`lb-row-final${entry.id === myIdRef.current ? ' lb-me' : ''}`}
                style={{ animationDelay: `${entry.rank * 0.08}s` }}>
                <span className="lb-rank-final">{entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`}</span>
                <span className="lb-name-final">{entry.name}</span>
                <span className="lb-score-final">{entry.score} pts</span>
              </div>
            ))}
          </div>
          <button className="btn btn-primary btn-lg" style={{ marginTop: 20 }} onClick={() => navigate('/')}>Jogar novamente</button>
        </div>
      </div>
    );
  }

  return null;
}
