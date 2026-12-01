'use client';
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from '@/lib/mentimeter/router';
import { QRCodeSVG } from 'qrcode.react';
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
    return <p className="text-muted" style={{ textAlign: 'center', padding: 20 }}>Aguardando respostas...</p>;

  const entries = buildWordFreq(words);
  const maxCount = Math.max(...entries.map(e => e.count));
  const minCount = Math.min(...entries.map(e => e.count));

  return (
    <div className="wc-host-display">
      {entries.map(({ word, count }, i) => {
        const ratio = maxCount === minCount ? 0.5 : (count - minCount) / (maxCount - minCount);
        const fontSize = Math.round(14 + ratio * 26);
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

export default function HostRoom() {
  const { code } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();

  const [phase, setPhase] = useState('lobby');
  const [participants, setParticipants] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [voteCounts, setVoteCounts] = useState({});
  const [totalVotes, setTotalVotes] = useState(0);
  const [results, setResults] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [timeLeft, setTimeLeft] = useState(0);
  const [isLast, setIsLast] = useState(false);
  const [copied, setCopied] = useState('');
  const [sending, setSending] = useState(false);
  const [wordCloudWords, setWordCloudWords] = useState([]);
  const [scaleDistribution, setScaleDistribution] = useState({});
  const [scaleAvg, setScaleAvg] = useState(null);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [qrFullscreen, setQrFullscreen] = useState(false);
  const [flyingEmojis, setFlyingEmojis] = useState([]);

  const timerRef          = useRef(null);
  const channelRef        = useRef(null);
  const sessionIdRef      = useRef(state?.sessionId || '');
  const activeQIdRef      = useRef(null);
  const autoResultRef     = useRef(false);
  const emojiIdRef        = useRef(0);
  const reconnectTimerRef = useRef(null);

  const title         = state?.title || 'Enquete';
  const questionCount = state?.questionCount || '?';
  const joinUrl       = `${window.location.origin}/m/${code}`;

  async function getToken() {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || '';
  }

  function startTimer(startTime, timeLimit) {
    clearInterval(timerRef.current);
    autoResultRef.current = true;
    const endTime = startTime + timeLimit * 1000;
    const tick = () => {
      const rem = Math.ceil((endTime - Date.now()) / 1000);
      setTimeLeft(rem <= 0 ? 0 : rem);
      if (rem <= 0) {
        clearInterval(timerRef.current);
        if (autoResultRef.current) { autoResultRef.current = false; handleShowResults(); }
      }
    };
    tick();
    timerRef.current = setInterval(tick, 200);
  }

  function addFlyingEmoji(emoji) {
    const id = ++emojiIdRef.current;
    const x = 10 + Math.random() * 80;
    setFlyingEmojis(prev => [...prev.slice(-19), { id, emoji, x }]);
    setTimeout(() => setFlyingEmojis(prev => prev.filter(e => e.id !== id)), 3000);
  }

  function applyQuestionStarted(question) {
    if (activeQIdRef.current === question.id) return;
    activeQIdRef.current = question.id;
    setCurrentQuestion(question);
    setVoteCounts({});
    setTotalVotes(0);
    setResults(null);
    setWordCloudWords([]);
    setScaleDistribution({});
    setScaleAvg(null);
    setPhase('active');
    startTimer(question.startTime, question.timeLimit);
  }

  function applyResults(data) {
    autoResultRef.current = false;
    if (data.voteCounts) setVoteCounts(data.voteCounts);
    if (data.words !== undefined) setWordCloudWords(data.words || []);
    if (data.distribution !== undefined) { setScaleDistribution(data.distribution || {}); setScaleAvg(data.avg || null); }
    setResults({ correctOptionId: data.correctOptionId || null });
    setLeaderboard(data.leaderboard || []);
    setIsLast(!!data.isLast);
    if (data.totalVotes !== undefined) setTotalVotes(data.totalVotes);
    setPhase('results');
    clearInterval(timerRef.current);
  }

  function applyFinished(data) {
    autoResultRef.current = false;
    setLeaderboard(data.leaderboard || []);
    setPhase('finished');
    clearInterval(timerRef.current);
    if (channelRef.current) supabase.removeChannel(channelRef.current);
  }

  async function loadParticipants(sid) {
    const { data } = await supabase.from('ment_participantes').select('id, name').eq('session_id', sid);
    if (data) setParticipants(data);
  }

  function subscribeRealtime(sid) {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    clearTimeout(reconnectTimerRef.current);

    const ch = supabase
      .channel(`host-${sid}-${Date.now()}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'ment_eventos',
        filter: `session_id=eq.${sid}`
      }, ({ new: row }) => {
        const { type, data } = row;
        switch (type) {
          case 'session:participant-joined':
            setParticipants(prev => {
              if (prev.find(p => p.id === data.participant.id)) return prev;
              return [...prev, data.participant];
            });
            break;
          case 'question:vote-update':
            setTotalVotes(data.totalVotes || 0);
            if (data.words !== undefined) {
              setWordCloudWords(data.words || []);
            } else if (data.distribution !== undefined) {
              setScaleDistribution(data.distribution || {});
              setScaleAvg(data.avg || null);
            } else if (data.voteCounts) {
              setVoteCounts(data.voteCounts);
            }
            break;
          case 'question:results': applyResults(data); break;
          case 'session:finished': applyFinished(data); break;
          case 'reaction': addFlyingEmoji(data.emoji); break;
          case 'timer:extended':
            if (currentQuestion) {
              startTimer(data.newStartTime, data.timeLimit);
            }
            break;
          default: break;
        }
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          setIsReconnecting(false);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setIsReconnecting(true);
          reconnectTimerRef.current = setTimeout(() => subscribeRealtime(sid), 3000);
        }
      });

    channelRef.current = ch;
  }

  useEffect(() => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    loadParticipants(sid);
    subscribeRealtime(sid);
    return () => {
      clearInterval(timerRef.current);
      clearTimeout(reconnectTimerRef.current);
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, []);

  useEffect(() => {
    if (!qrFullscreen) return;
    const onKey = (e) => { if (e.key === 'Escape') setQrFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [qrFullscreen]);

  async function sendCmd(action) {
    setSending(true);
    try {
      for (let i = 0; i < 5; i++) {
        try {
          const token = await getToken();
          const res = await fetch('/api/mentimeter?action=host-cmd', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ code, action })
          });
          const data = await res.json();
          if (res.ok) return data;
          if (i < 4) await new Promise(r => setTimeout(r, 1000));
        } catch {
          if (i < 4) await new Promise(r => setTimeout(r, 1000));
        }
      }
      return null;
    } finally {
      setSending(false);
    }
  }

  async function handleStartQuestion() {
    const data = await sendCmd('start-question');
    if (!data) return;
    if (data.finished) applyFinished({ leaderboard: data.leaderboard });
    else { setIsLast(data.isLast); applyQuestionStarted(data.question); }
  }

  async function handleShowResults() {
    const data = await sendCmd('show-results');
    if (data) applyResults(data);
  }

  async function handleEndSession() {
    const data = await sendCmd('end-session');
    if (data) applyFinished({ leaderboard: data.leaderboard });
  }

  async function handleExtendTimer() {
    setSending(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/mentimeter?action=extend-timer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ code })
      });
      const data = await res.json();
      if (res.ok && currentQuestion) {
        startTimer(data.newStartTime, currentQuestion.timeLimit);
      }
    } catch {} finally { setSending(false); }
  }

  function copyText(text, label) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(''), 2000);
    });
  }

  const reconnectBanner = isReconnecting
    ? <div className="reconnect-banner reconnect-banner-host">⟳ Reconectando...</div>
    : null;

  /* ── Finished ── */
  if (phase === 'finished') {
    return (
      <div className="page center">
        <div className="card text-center" style={{ maxWidth: 480, width: '100%' }}>
          <div className="trophy">🏆</div>
          <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Fim da Sessão!</h1>
          <p className="text-muted" style={{ marginBottom: 8 }}>Classificação final</p>
          <div className="final-leaderboard">
            {leaderboard.map(entry => (
              <div key={entry.id || entry.name} className="lb-row-final" style={{ animationDelay: `${entry.rank * 0.1}s` }}>
                <span className="lb-rank-final">
                  {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`}
                </span>
                <span className="lb-name-final">{entry.name}</span>
                <span className="lb-score-final">{entry.score} pts</span>
              </div>
            ))}
            {leaderboard.length === 0 && <p className="text-muted">Nenhum participante pontuou.</p>}
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 24 }}>
            <button className="btn btn-primary btn-lg" onClick={() => navigate('/dashboard')}>📊 Ver histórico</button>
            <button className="btn btn-outline btn-lg" onClick={() => navigate('/')}>Nova Sessão</button>
          </div>
        </div>
      </div>
    );
  }

  const qType = currentQuestion?.type || 'multiple_choice';
  const maxVotes = qType === 'multiple_choice' && currentQuestion
    ? Math.max(...currentQuestion.options.map(o => voteCounts[o.id] || 0), 1)
    : 1;
  const maxScaleCnt = Math.max(...Object.values(scaleDistribution).map(Number), 1);

  return (
    <div className="host-layout" style={{ position: 'relative' }}>
      {reconnectBanner}

      {/* Flying emoji overlay */}
      <div className="flying-emoji-container" aria-hidden="true">
        {flyingEmojis.map(({ id, emoji, x }) => (
          <div key={id} className="flying-emoji" style={{ left: `${x}%` }}>{emoji}</div>
        ))}
      </div>

      {/* QR Fullscreen overlay */}
      {qrFullscreen && (
        <div className="qr-fullscreen-overlay" onClick={() => setQrFullscreen(false)}>
          <div className="qr-fullscreen-content" onClick={e => e.stopPropagation()}>
            <div style={{ background: '#fff', padding: 20, borderRadius: 16, marginBottom: 24 }}>
              <QRCodeSVG value={joinUrl} size={280} />
            </div>
            <div className="qr-fullscreen-code">{code}</div>
            <div className="qr-fullscreen-url">{joinUrl}</div>
            <button className="btn btn-outline btn-lg" style={{ marginTop: 24 }} onClick={() => setQrFullscreen(false)}>
              ✕ Fechar
            </button>
            <p style={{ marginTop: 12, fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>ou pressione Esc</p>
          </div>
        </div>
      )}

      <div className="host-sidebar">
        <div className="room-code-display">
          <div className="room-code-label">Código da Sala</div>
          <div className="room-code-big">{code}</div>
          <div className="room-code-actions">
            <button className="btn btn-sm btn-outline" onClick={() => copyText(code, 'code')}>
              {copied === 'code' ? '✓ Copiado!' : '📋 Código'}
            </button>
            <button className="btn btn-sm btn-outline" onClick={() => copyText(joinUrl, 'link')}>
              {copied === 'link' ? '✓ Copiado!' : '🔗 Link'}
            </button>
          </div>
          <div className="join-url">{joinUrl.replace(/^https?:\/\//, '')}</div>
        </div>

        <div className="participants-panel">
          <div className="panel-header">
            <span>👥 Participantes</span>
            <span className="count-badge">{participants.length}</span>
          </div>
          <div className="participants-list">
            {participants.length === 0
              ? <p className="text-muted text-center" style={{ padding: 16 }}>Aguardando...</p>
              : participants.map(p => <div key={p.id} className="participant-item">👤 {p.name}</div>)
            }
          </div>
        </div>

        {phase === 'lobby' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, color: 'var(--text-dim)', textAlign: 'center' }}>
              {questionCount} pergunta{questionCount !== 1 ? 's' : ''} preparadas
            </div>
            <button className="btn btn-primary btn-full btn-lg"
              onClick={handleStartQuestion}
              disabled={participants.length === 0 || sending}>
              {sending ? '⏳ Aguarde...' : '▶ Iniciar Pergunta 1'}
            </button>
            {participants.length === 0 && (
              <p style={{ fontSize: 12, color: 'var(--text-dim)', textAlign: 'center' }}>Aguardando pelo menos 1 participante</p>
            )}
          </div>
        )}

        {phase === 'active' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
              {totalVotes}/{participants.length} responderam
            </div>
            <button className="btn btn-yellow btn-full btn-lg" onClick={handleShowResults} disabled={sending}>
              {sending ? '⏳ Aguarde...' : '📊 Mostrar Resultados'}
            </button>
            <button className="btn btn-outline btn-sm btn-full" onClick={handleExtendTimer} disabled={sending}
              title="Adicionar 10 segundos ao timer">
              +10s ⏱
            </button>
          </div>
        )}

        {phase === 'results' && (
          <button className="btn btn-primary btn-full btn-lg"
            onClick={isLast ? handleEndSession : handleStartQuestion}
            disabled={sending}>
            {sending ? '⏳ Aguarde...' : isLast ? '🏁 Encerrar Sessão' : '▶ Próxima Pergunta'}
          </button>
        )}
      </div>

      <div className="host-main">
        {phase === 'lobby' && (
          <div className="lobby-display">
            <div className="lobby-icon">🎯</div>
            <h1 style={{ fontSize: 32, fontWeight: 800, marginBottom: 12 }}>{title}</h1>
            <p className="text-muted" style={{ marginBottom: 24 }}>
              Compartilhe o código <strong style={{ color: 'var(--purple-l)' }}>{code}</strong>
            </p>
            <div className="qr-placeholder">
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                <div
                  style={{ background: '#fff', padding: 12, borderRadius: 12, cursor: 'pointer' }}
                  onClick={() => setQrFullscreen(true)}
                  title="Clique para tela cheia"
                >
                  <QRCodeSVG value={joinUrl} size={160} />
                </div>
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 4 }}>
                Clique no QR para tela cheia · Link para participar:
              </p>
              <div className="qr-url">{joinUrl}</div>
              <button className="btn btn-sm btn-outline" style={{ marginTop: 12 }} onClick={() => copyText(joinUrl, 'lobby')}>
                {copied === 'lobby' ? '✓ Copiado!' : '📋 Copiar link'}
              </button>
            </div>
            {participants.length > 0 && (
              <p style={{ marginTop: 20, fontSize: 14, color: 'var(--green)' }}>
                ✓ {participants.length} participante{participants.length !== 1 ? 's' : ''} na sala
              </p>
            )}
          </div>
        )}

        {(phase === 'active' || phase === 'results') && currentQuestion && (
          <div className="question-display">
            <div className="question-meta">
              <span>Pergunta {currentQuestion.index + 1} / {currentQuestion.total}</span>
              {phase === 'active' && (
                <div className={`timer-host${timeLeft <= 5 ? ' timer-urgent' : ''}`}>{timeLeft}s</div>
              )}
              <span style={{ color: phase === 'results' ? 'var(--green)' : 'var(--text-muted)' }}>
                {totalVotes}/{participants.length} responderam
              </span>
            </div>

            {currentQuestion.image && <img src={currentQuestion.image} alt="" className="question-img-host" />}
            <h2 className="question-text-host">{currentQuestion.text}</h2>

            {qType === 'multiple_choice' && (
              <div className="vote-bars">
                {currentQuestion.options.map((option, i) => {
                  const votes = voteCounts[option.id] || 0;
                  const pct = participants.length > 0 ? Math.round((votes / participants.length) * 100) : 0;
                  const isCorrect = results?.correctOptionId === option.id;
                  return (
                    <div key={option.id} className={`vote-bar-row${isCorrect ? ' vote-bar-correct' : ''}`}>
                      <div className="vote-bar-label">
                        {option.image && <img src={option.image} alt="" className="vote-option-img" />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {option.text || `Opção ${i + 1}`}
                        </span>
                        {isCorrect && <span className="correct-mark">✓</span>}
                      </div>
                      <div className="vote-bar-track">
                        <div className={`vote-bar-fill option-color-${i}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="vote-count">{votes}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {qType === 'word_cloud' && <WordCloudDisplay words={wordCloudWords} />}

            {qType === 'scale' && (
              <div className="scale-host-bars">
                {[1, 2, 3, 4, 5].map(v => {
                  const cnt = scaleDistribution[String(v)] || 0;
                  const pct = Math.round((cnt / maxScaleCnt) * 100);
                  return (
                    <div key={v} className="vote-bar-row">
                      <div className="vote-bar-label" style={{ minWidth: 40, maxWidth: 40, justifyContent: 'center', fontWeight: 800, fontSize: 18 }}>{v}</div>
                      <div className="vote-bar-track">
                        <div className="vote-bar-fill option-color-0" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="vote-count">{cnt}</span>
                    </div>
                  );
                })}
                {scaleAvg && (
                  <div style={{ marginTop: 12, textAlign: 'center', fontSize: 18, fontWeight: 700, color: 'var(--purple-l)' }}>
                    Média: {scaleAvg}
                  </div>
                )}
                {currentQuestion.minLabel && currentQuestion.maxLabel && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 12, color: 'var(--text-dim)' }}>
                    <span>1 = {currentQuestion.minLabel}</span>
                    <span>5 = {currentQuestion.maxLabel}</span>
                  </div>
                )}
              </div>
            )}

            {phase === 'results' && leaderboard.length > 0 && (
              <div className="results-leaderboard">
                <h3>🏆 Placar</h3>
                <div className="lb-grid">
                  {leaderboard.slice(0, 5).map(entry => (
                    <div key={entry.id || entry.name} className="lb-entry">
                      <span className="lb-rank">
                        {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`}
                      </span>
                      <span className="lb-name">{entry.name}</span>
                      <span className="lb-pts">{entry.score} pts</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
