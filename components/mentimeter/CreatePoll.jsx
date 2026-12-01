'use client';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from '@/lib/mentimeter/router';
import { supabase } from '@/lib/mentimeter/supabase';
import { useAuth } from '@/lib/mentimeter/auth';

const DRAFT_KEY = 'polllive_draft';

let idCounter = 0;
function uid() { return `${Date.now()}-${++idCounter}`; }

function newOption(isCorrect = false) {
  return { id: uid(), text: '', image: null, isCorrect };
}

function newQuestion(type = 'multiple_choice') {
  return {
    id: uid(),
    type,
    text: '',
    image: null,
    hasCorrectAnswer: type === 'multiple_choice',
    timeLimit: 20,
    options: type === 'multiple_choice' ? [newOption(true), newOption(false)] : [],
    minLabel: '',
    maxLabel: ''
  };
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const MAX_PX = 900;
        let { width, height } = img;
        if (width > MAX_PX || height > MAX_PX) {
          if (width > height) { height = Math.round(height * MAX_PX / width); width = MAX_PX; }
          else { width = Math.round(width * MAX_PX / height); height = MAX_PX; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleFileUpload(file, onResult) {
  if (file.size > 10 * 1024 * 1024) { alert('Imagem muito grande. Máximo 10MB.'); return; }
  const data = await compressImage(file);
  onResult(data);
}

const TYPE_LABELS = {
  multiple_choice: '🔘 Múltipla Escolha',
  word_cloud:      '☁️ Nuvem de Palavras',
  scale:           '📊 Escala 1–5'
};

function QuestionPreview({ question, onClose }) {
  const qType = question.type || 'multiple_choice';

  return (
    <div className="preview-overlay" onClick={onClose}>
      <div className="preview-device" onClick={e => e.stopPropagation()}>
        <div className="preview-device-bar">
          <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>Preview — como o participante verá</span>
          <button className="btn-icon" onClick={onClose} style={{ fontSize: 18 }}>✕</button>
        </div>
        <div className="preview-device-screen">
          <div className="question-header" style={{ pointerEvents: 'none' }}>
            <span className="progress-text">1/1</span>
            <div className="timer">{question.timeLimit}</div>
            <div className="score-badge">0 pts</div>
          </div>
          <div className="question-body">
            {question.image && (
              <div className="question-image-container">
                <img src={question.image} alt="" className="question-image" />
              </div>
            )}
            <h2 className="question-text">
              {question.text || <span style={{ opacity: 0.4, fontStyle: 'italic' }}>Texto da pergunta...</span>}
            </h2>
          </div>

          {qType === 'multiple_choice' && (
            <div className={`options-grid options-${Math.max(question.options.filter(o => o.text).length, 2)}`}>
              {question.options.filter(o => o.text).map((opt, i) => (
                <button key={opt.id} className={`option-btn option-color-${i}`}
                  style={{ cursor: 'default' }} tabIndex={-1}>
                  {opt.image && <img src={opt.image} alt="" className="option-img" />}
                  <span className="option-text">{opt.text}</span>
                </button>
              ))}
              {question.options.filter(o => o.text).length === 0 && (
                <p style={{ textAlign: 'center', color: 'var(--text-dim)', padding: 20, fontSize: 13 }}>
                  Adicione opções para visualizar
                </p>
              )}
            </div>
          )}

          {qType === 'word_cloud' && (
            <div className="text-question-area" style={{ pointerEvents: 'none' }}>
              <p className="text-question-hint">Digite sua resposta:</p>
              <input className="input word-input" placeholder="Escreva aqui..." readOnly />
              <button className="btn btn-primary btn-full btn-lg" style={{ marginTop: 12, opacity: 0.6 }} disabled>
                Enviar →
              </button>
            </div>
          )}

          {qType === 'scale' && (
            <div className="text-question-area" style={{ pointerEvents: 'none' }}>
              <div className="scale-end-labels">
                <span>{question.minLabel || '1'}</span>
                <span>{question.maxLabel || '5'}</span>
              </div>
              <div className="scale-buttons">
                {[1, 2, 3, 4, 5].map(v => (
                  <button key={v} className="scale-btn" disabled>{v}</button>
                ))}
              </div>
              {question.minLabel && question.maxLabel && (
                <div className="scale-end-labels" style={{ marginTop: 6, fontSize: 12 }}>
                  <span>{question.minLabel}</span>
                  <span>{question.maxLabel}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CreatePoll() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const loaded = location.state?.loadedPoll;

  const [title, setTitle] = useState(loaded?.title || '');
  const [questions, setQuestions] = useState(() => {
    if (!loaded?.questions?.length) return [newQuestion()];
    return loaded.questions.map(q => ({
      ...q,
      id: uid(),
      type: q.type || 'multiple_choice',
      options: (q.options || []).map(o => ({ ...o, id: uid() })),
      minLabel: q.minLabel || '',
      maxLabel: q.maxLabel || ''
    }));
  });
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const [showDraftBanner, setShowDraftBanner] = useState(false);
  const [previewQuestion, setPreviewQuestion] = useState(null);
  const draftTimerRef = useRef(null);

  // Draft auto-save (skip when editing a saved poll)
  useEffect(() => {
    if (loaded) return;
    clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(() => {
      try {
        const draftData = {
          title,
          questions: questions.map(q => ({
            ...q,
            image: q.image?.startsWith('http') ? q.image : null,
            options: (q.options || []).map(o => ({ ...o, image: o.image?.startsWith('http') ? o.image : null }))
          }))
        };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draftData));
      } catch {}
    }, 1000);
    return () => clearTimeout(draftTimerRef.current);
  }, [title, questions, loaded]);

  // Check for saved draft on mount (only in create mode)
  useEffect(() => {
    if (loaded) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft?.title || draft?.questions?.length > 1) setShowDraftBanner(true);
      }
    } catch {}
  }, []);

  function addQuestion() { setQuestions(qs => [...qs, newQuestion()]); }

  function removeQuestion(qId) { setQuestions(qs => qs.filter(q => q.id !== qId)); }

  function updateQ(qId, field, value) {
    setQuestions(qs => qs.map(q => q.id === qId ? { ...q, [field]: value } : q));
  }

  function setType(qId, type) {
    setQuestions(qs => qs.map(q => {
      if (q.id !== qId) return q;
      return {
        ...q,
        type,
        hasCorrectAnswer: type === 'multiple_choice',
        options: type === 'multiple_choice' ? (q.options.length >= 2 ? q.options : [newOption(true), newOption(false)]) : []
      };
    }));
  }

  function addOption(qId) {
    setQuestions(qs => qs.map(q => {
      if (q.id !== qId || q.options.length >= 4) return q;
      return { ...q, options: [...q.options, newOption()] };
    }));
  }

  function removeOption(qId, oId) {
    setQuestions(qs => qs.map(q => {
      if (q.id !== qId) return q;
      const opts = q.options.filter(o => o.id !== oId);
      if (q.hasCorrectAnswer && opts.length > 0 && !opts.some(o => o.isCorrect)) opts[0] = { ...opts[0], isCorrect: true };
      return { ...q, options: opts };
    }));
  }

  function updateOption(qId, oId, field, value) {
    setQuestions(qs => qs.map(q => {
      if (q.id !== qId) return q;
      return { ...q, options: q.options.map(o => o.id === oId ? { ...o, [field]: value } : o) };
    }));
  }

  function setCorrect(qId, oId) {
    setQuestions(qs => qs.map(q => {
      if (q.id !== qId) return q;
      return { ...q, options: q.options.map(o => ({ ...o, isCorrect: o.id === oId })) };
    }));
  }

  function setHasCorrect(qId, val) {
    setQuestions(qs => qs.map(q => {
      if (q.id !== qId) return q;
      const opts = q.options.map((o, i) => ({ ...o, isCorrect: val && i === 0 }));
      return { ...q, hasCorrectAnswer: val, options: opts };
    }));
  }

  function validate() {
    if (!title.trim()) return 'Adicione um título à sessão.';
    if (questions.length === 0) return 'Adicione pelo menos uma pergunta.';
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const n = i + 1;
      if (!q.text.trim()) return `Pergunta ${n}: adicione o texto da pergunta.`;
      if (q.type === 'multiple_choice' || !q.type) {
        const validOpts = q.options.filter(o => o.text.trim());
        if (validOpts.length < 2) return `Pergunta ${n}: preencha pelo menos 2 opções.`;
        if (q.hasCorrectAnswer && !validOpts.some(o => o.isCorrect)) return `Pergunta ${n}: marque a resposta correta.`;
      }
    }
    return null;
  }

  async function handleLaunch() {
    const err = validate();
    if (err) { setError(err); return; }

    setIsCreating(true);
    setError('');

    const cleanQuestions = questions.map(q => {
      if (q.type === 'word_cloud' || q.type === 'scale') {
        return { id: q.id, type: q.type, text: q.text.trim(), image: q.image,
                 hasCorrectAnswer: false, timeLimit: q.timeLimit, options: [],
                 minLabel: q.minLabel, maxLabel: q.maxLabel };
      }
      return { ...q, options: q.options.filter(o => o.text.trim()) };
    });

    try {
      // Step 1: Save/update poll in Supabase FIRST to get poll_id
      let pollId = loaded?.id || null;
      if (user) {
        const pollData = { user_id: user.id, title: title.trim(), questions: cleanQuestions };
        if (pollId) {
          await supabase.from('ment_enquetes').update(pollData).eq('id', pollId);
        } else {
          const { data: newPoll } = await supabase.from('ment_enquetes').insert(pollData).select('id').single();
          pollId = newPoll?.id || null;
        }
      }

      // Step 2: Create session with poll_id
      const { data: { session: authSession } } = await supabase.auth.getSession();
      const payload = JSON.stringify({ title: title.trim(), questions: cleanQuestions, pollId });
      console.log('[create] payload KB:', (payload.length / 1024).toFixed(1));

      const res = await fetch('/api/mentimeter?action=create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authSession?.access_token}` },
        body: payload
      });

      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch {
        console.error('[create] non-JSON response', res.status, text.slice(0, 200));
        throw new Error(`Resposta inválida do servidor (${res.status})`);
      }

      if (!res.ok) throw new Error(json.error || `Erro ${res.status}`);

      // Step 3: Update last_code on poll
      if (pollId && json.code) {
        await supabase.from('ment_enquetes').update({ last_code: json.code }).eq('id', pollId);
      }

      localStorage.removeItem(DRAFT_KEY);
      const { code, sessionId, title: t, questionCount, questions: processedQuestions } = json;
      navigate(`/host/${code}`, { state: { title: t, questionCount, questions: processedQuestions, sessionId } });
    } catch (e) {
      console.error('[create] catch:', e.name, e.message);
      setError(e.message || 'Erro ao criar sessão. Tente novamente.');
      setIsCreating(false);
    }
  }

  return (
    <div className="create-page">
      <div className="create-header">
        <button className="btn-link" onClick={() => navigate('/')}>← Voltar</button>
        <h1>Criar Enquete</h1>
        <button className="btn btn-primary" onClick={handleLaunch} disabled={isCreating}>
          {isCreating ? '⏳ Criando...' : '🚀 Lançar Sessão'}
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {showDraftBanner && (
        <div className="draft-banner">
          <span>📝 Rascunho encontrado</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm btn-primary" onClick={() => {
              try {
                const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
                if (draft?.title) setTitle(draft.title);
                if (draft?.questions?.length) {
                  setQuestions(draft.questions.map(q => ({
                    ...q, id: uid(),
                    options: (q.options || []).map(o => ({ ...o, id: uid() }))
                  })));
                }
              } catch {}
              setShowDraftBanner(false);
            }}>Restaurar</button>
            <button className="btn btn-sm btn-ghost" onClick={() => {
              localStorage.removeItem(DRAFT_KEY);
              setShowDraftBanner(false);
            }}>Descartar</button>
          </div>
        </div>
      )}

      <div className="create-content">
        <input
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Título da sessão (ex: Quiz de Geografia)"
          className="input title-input"
        />

        {questions.map((q, qIndex) => (
          <div key={q.id} className="question-card">
            <div className="question-card-header">
              <span className="question-number">Pergunta {qIndex + 1}</span>
              <div className="question-controls">
                <button className="btn btn-xs btn-ghost" title="Pré-visualizar"
                  onClick={() => setPreviewQuestion(q)}>👁 Preview</button>
                {questions.length > 1 && (
                  <button className="btn-icon" style={{ color: 'var(--red)' }} onClick={() => removeQuestion(q.id)}>🗑</button>
                )}
              </div>
            </div>

            {/* Type selector */}
            <div className="type-selector">
              {Object.entries(TYPE_LABELS).map(([t, label]) => (
                <button
                  key={t}
                  className={`type-btn ${q.type === t ? 'active' : ''}`}
                  onClick={() => setType(q.id, t)}
                >
                  {label}
                </button>
              ))}
            </div>

            <textarea
              value={q.text}
              onChange={e => updateQ(q.id, 'text', e.target.value)}
              placeholder="Digite sua pergunta..."
              className="input textarea"
              rows={2}
            />

            {/* Question image */}
            <div className="image-section">
              <span className="label-sm">Imagem da pergunta (opcional)</span>
              <div className="image-input-row">
                <input
                  type="text"
                  placeholder="URL da imagem (https://...)"
                  value={q.image && q.image.startsWith('http') ? q.image : ''}
                  onChange={e => updateQ(q.id, 'image', e.target.value || null)}
                  className="input input-sm"
                  style={{ flex: 1 }}
                />
                <label className="btn btn-sm btn-outline" style={{ cursor: 'pointer' }}>
                  📁 Upload
                  <input type="file" accept="image/*" hidden onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) handleFileUpload(file, data => updateQ(q.id, 'image', data));
                    e.target.value = '';
                  }} />
                </label>
                {q.image && <button className="btn btn-sm btn-ghost" onClick={() => updateQ(q.id, 'image', null)}>✕</button>}
              </div>
              {q.image && <img src={q.image} alt="Preview" className="image-preview" onError={() => updateQ(q.id, 'image', null)} />}
            </div>

            {/* Multiple choice options */}
            {(q.type === 'multiple_choice' || !q.type) && (
              <>
                <div className="options-section">
                  <span className="label-sm">
                    Opções {q.hasCorrectAnswer
                      ? '— clique no círculo para marcar a correta'
                      : '— sem resposta certa (todos ganham por velocidade)'}
                  </span>
                  <label className="toggle-label" style={{ marginBottom: 4 }}>
                    <input type="checkbox" checked={q.hasCorrectAnswer}
                      onChange={e => setHasCorrect(q.id, e.target.checked)} />
                    Tem resposta correta
                  </label>
                  {q.options.map((opt, oIndex) => (
                    <div key={opt.id} className={`option-editor option-color-${oIndex}-bg`}>
                      {q.hasCorrectAnswer && (
                        <input type="radio" name={`correct-${q.id}`} checked={opt.isCorrect}
                          onChange={() => setCorrect(q.id, opt.id)}
                          className="radio-correct" title="Resposta correta" />
                      )}
                      <div className="option-inputs">
                        <input type="text" value={opt.text}
                          onChange={e => updateOption(q.id, opt.id, 'text', e.target.value)}
                          placeholder={`Opção ${oIndex + 1}`} className="input input-sm" />
                        <div className="option-image-row">
                          <input type="text" placeholder="URL de imagem (opcional)"
                            value={opt.image && opt.image.startsWith('http') ? opt.image : ''}
                            onChange={e => updateOption(q.id, opt.id, 'image', e.target.value || null)}
                            className="input input-xs" style={{ flex: 1 }} />
                          <label className="btn btn-xs btn-outline" style={{ cursor: 'pointer', flexShrink: 0 }}>
                            📁
                            <input type="file" accept="image/*" hidden onChange={e => {
                              const file = e.target.files?.[0];
                              if (file) handleFileUpload(file, data => updateOption(q.id, opt.id, 'image', data));
                              e.target.value = '';
                            }} />
                          </label>
                          {opt.image && (
                            <>
                              <img src={opt.image} alt="" className="option-preview" onError={() => updateOption(q.id, opt.id, 'image', null)} />
                              <button className="btn btn-xs btn-ghost" onClick={() => updateOption(q.id, opt.id, 'image', null)}>✕</button>
                            </>
                          )}
                        </div>
                      </div>
                      {q.options.length > 2 && (
                        <button className="btn-icon" onClick={() => removeOption(q.id, opt.id)}>✕</button>
                      )}
                    </div>
                  ))}
                  {q.options.length < 4 && (
                    <button className="btn btn-ghost btn-sm" onClick={() => addOption(q.id)}>+ Adicionar opção</button>
                  )}
                </div>
              </>
            )}

            {/* Scale labels */}
            {q.type === 'scale' && (
              <div className="scale-labels-editor">
                <span className="label-sm">Rótulos da escala (opcional)</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <div className="label-sm" style={{ marginBottom: 4 }}>Label "1"</div>
                    <input type="text" value={q.minLabel}
                      onChange={e => updateQ(q.id, 'minLabel', e.target.value)}
                      placeholder="Ex: Discordo totalmente" className="input input-sm" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div className="label-sm" style={{ marginBottom: 4 }}>Label "5"</div>
                    <input type="text" value={q.maxLabel}
                      onChange={e => updateQ(q.id, 'maxLabel', e.target.value)}
                      placeholder="Ex: Concordo totalmente" className="input input-sm" />
                  </div>
                </div>
              </div>
            )}

            {/* Word cloud hint */}
            {q.type === 'word_cloud' && (
              <div className="wc-hint">
                ☁️ Os participantes digitarão uma palavra ou frase curta. As respostas formarão uma nuvem.
              </div>
            )}

            {/* Time limit */}
            <div className="time-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="label-sm">Tempo por pergunta</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--purple-l)' }}>{q.timeLimit}s</span>
              </div>
              <input type="range" min={10} max={60} step={5} value={q.timeLimit}
                onChange={e => updateQ(q.id, 'timeLimit', Number(e.target.value))} className="slider" />
              <div className="slider-labels"><span>10s</span><span>60s</span></div>
            </div>
          </div>
        ))}

        <button className="btn btn-outline btn-full add-question-btn" onClick={addQuestion}>
          + Nova Pergunta
        </button>

        <div style={{ height: 40 }} />
      </div>

      {previewQuestion && (
        <QuestionPreview question={previewQuestion} onClose={() => setPreviewQuestion(null)} />
      )}
    </div>
  );
}
