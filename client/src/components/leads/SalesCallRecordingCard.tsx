import React, { useEffect, useState, useRef, useCallback } from 'react';

const API_BASE = process.env.REACT_APP_API_URL || '/api/v1';
/** The server hands out play links starting with /api/v1; point them at the same server as API_BASE. */
const playSrc = (u: string) => (/^https?:/i.test(u) ? u : API_BASE.replace(/\/api\/v1\/?$/, '') + u);

const getHeaders = () => {
  const token = localStorage.getItem('token');
  const tenantId = localStorage.getItem('tenantId');
  return {
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(tenantId && { 'X-Tenant-Id': tenantId }),
  };
};

interface Scores {
  opening: number; needsDiscovery: number; productKnowledge: number;
  objectionHandling: number; closingAttempt: number; professionalism: number;
}

interface Analysis {
  transcript: string; summary: string; qualityScore: number;
  scores: Scores; keyMoments: string[]; improvements: string[];
  competitorsMentioned: string[]; sentimentOverall: string;
  leadInterestLevel: string; callDurationSeconds: number;
  wordsPerMinute: number; processedAt: string;
  // Coach v2 (docs/design/sales-call-coach.md)
  version?: number; playbookVersion?: number; language?: string; callType?: string;
  transcriptEnglish?: string; topTip?: string; tooShort?: boolean; nextCall?: string;
  strengths?: { quote: string; why: string }[];
  moments?: CoachMoment[];
  playbookSteps?: { step: string; status: 'done' | 'partly' | 'missed'; note?: string }[];
  wrongInfo?: { said: string; correct: string }[];
  objectionsRaised?: string[];
}

interface CoachMoment {
  kind: string; leadSaid?: string; agentSaid?: string; why: string;
  betterLine: string; betterLineEnglish?: string; playbookRef?: string; atSec?: number;
}

const KIND_LABEL: Record<string, string> = {
  objection: 'Objection', missed_question: 'Missed question', weak_close: 'Weak close', wrong_info: 'Wrong info',
  tone: 'Tone', talked_over: 'Talked over the student', other: 'Moment',
};
const CALL_TYPE_LABEL: Record<string, string> = {
  first_call: 'First call', after_demo: 'After demo', fee_discussion: 'Fee discussion', follow_up: 'Follow-up', other: 'Call',
};
const STEP_ICON: Record<string, { icon: string; cls: string; label: string }> = {
  done: { icon: 'fa-circle-check', cls: 'text-success', label: 'Done' },
  partly: { icon: 'fa-circle-half-stroke', cls: 'text-warning', label: 'Partly' },
  missed: { icon: 'fa-circle-xmark', cls: 'text-danger', label: 'Missed' },
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

interface Recording {
  _id: string; fileName: string; fileSize: number; mimeType: string;
  durationSeconds?: number; status: 'uploaded' | 'processing' | 'processed' | 'failed';
  processingProgress: number; analysis?: Analysis;
  errorMessage?: string; notes?: string;
  /** Signed link that plays the audio for a few hours (an <audio> tag cannot send the login header). */
  playUrl?: string;
  recordedBy?: { name?: string; firstName?: string; lastName?: string; email?: string };
  createdAt: string;
}

interface Props {
  leadId: string;
}

function formatDuration(secs?: number) {
  if (!secs) return '--';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

const SCORE_LABELS: Record<keyof Scores, string> = {
  opening: 'Opening', needsDiscovery: 'Needs Discovery',
  productKnowledge: 'Product Knowledge', objectionHandling: 'Objection Handling',
  closingAttempt: 'Closing', professionalism: 'Professionalism',
};

const statusBadge = (status: string, progress: number) => {
  switch (status) {
    case 'processing': return <span className="badge bg-warning text-dark"><i className="fas fa-spinner fa-spin me-1" />Processing {progress}%</span>;
    case 'processed': return <span className="badge bg-success"><i className="fas fa-check me-1" />Analysed</span>;
    case 'failed': return <span className="badge bg-danger"><i className="fas fa-times me-1" />Failed</span>;
    default: return <span className="badge bg-secondary"><i className="fas fa-clock me-1" />Uploaded</span>;
  }
};

/** Coach v2 view: the one thing to practise, wrong-info alerts, "say this instead" cards, checklist. */
function CoachView({ rec, onJump, onTranslated }: { rec: Recording; onJump: (sec: number) => void; onTranslated: (english: string) => void }) {
  const a = rec.analysis!;
  const [voted, setVoted] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState<number | null>(null);
  const [showT, setShowT] = useState<'none' | 'original' | 'english'>('none');
  const [translating, setTranslating] = useState(false);
  const [err, setErr] = useState('');

  const vote = async (i: number, useful: boolean) => {
    setVoted((v) => ({ ...v, [i]: useful }));
    try {
      await fetch(`${API_BASE}/sales-call-recordings/${rec._id}/feedback`, { method: 'POST', headers: { ...getHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ momentIndex: i, useful }) });
    } catch { /* the vote is a nicety */ }
  };
  const copy = async (i: number, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(i); setTimeout(() => setCopied(null), 1500); } catch { /* no clipboard */ }
  };
  const english = async () => {
    if (a.transcriptEnglish) { setShowT('english'); return; }
    setTranslating(true); setErr('');
    try {
      const r = await fetch(`${API_BASE}/sales-call-recordings/${rec._id}/translate`, { method: 'POST', headers: getHeaders() });
      const d = await r.json();
      if (!d.success) throw new Error(d.message || 'Could not translate');
      onTranslated(d.data.transcriptEnglish);
      setShowT('english');
    } catch (e: any) { setErr(e.message); }
    finally { setTranslating(false); }
  };

  if (a.tooShort) {
    return <div className="small text-muted py-2"><i className="fas fa-volume-xmark me-1" />{a.summary || 'Not enough was said on this call to coach it.'}</div>;
  }

  return (
    <div className="pt-2">
      <div className="d-flex flex-wrap gap-2 mb-2">
        {a.callType && <span className="badge bg-light text-dark border">{CALL_TYPE_LABEL[a.callType] || a.callType}</span>}
        {a.language && <span className="badge bg-light text-dark border"><i className="fas fa-language me-1" />{a.language}</span>}
        <span className="badge bg-light text-dark border">Lead interest: {a.leadInterestLevel}</span>
        {a.playbookVersion ? <span className="badge bg-light text-muted border">Playbook v{a.playbookVersion}</span> : null}
      </div>

      {a.topTip && (
        <div className="p-2 mb-3 rounded" style={{ background: '#eef2ff', border: '1px solid #c7d2fe' }}>
          <div className="fw-semibold small" style={{ color: '#3730a3' }}><i className="fas fa-bullseye me-1" />Practise this</div>
          <div className="small">{a.topTip}</div>
        </div>
      )}

      {(a.wrongInfo || []).length > 0 && (
        <div className="alert alert-danger py-2 small mb-3">
          <div className="fw-semibold mb-1"><i className="fas fa-triangle-exclamation me-1" />Wrong information on this call</div>
          {a.wrongInfo!.map((w, i) => <div key={i}>Said: “{w.said}” → <strong>{w.correct}</strong></div>)}
        </div>
      )}

      <p className="small text-muted mb-3">{a.summary}</p>

      {(a.moments || []).length > 0 && (
        <div className="mb-3">
          <div className="fw-semibold small mb-2"><i className="fas fa-comments me-1 text-primary" />Say this instead</div>
          {a.moments!.map((m, i) => (
            <div key={i} className="bg-white border rounded p-2 mb-2 small">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <span className="badge bg-secondary-subtle text-dark border">{KIND_LABEL[m.kind] || 'Moment'}{m.playbookRef ? ` · ${m.playbookRef}` : ''}</span>
                {typeof m.atSec === 'number' && <button className="btn btn-link btn-sm p-0" onClick={() => onJump(m.atSec!)}><i className="fas fa-play me-1" />{mmss(m.atSec)}</button>}
              </div>
              {m.leadSaid && <div className="text-muted"><strong>Student:</strong> “{m.leadSaid}”</div>}
              {m.agentSaid && <div className="text-muted"><strong>You said:</strong> “{m.agentSaid}”</div>}
              <div className="mt-1"><i className="fas fa-circle-info me-1 text-warning" />{m.why}</div>
              <div className="mt-2 p-2 rounded" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                <div className="d-flex justify-content-between gap-2">
                  <div><strong className="text-success">Better: </strong>{m.betterLine}</div>
                  <button className="btn btn-sm btn-outline-success py-0 px-2 flex-shrink-0" onClick={() => copy(i, m.betterLine)} aria-label="Copy the better line">{copied === i ? 'Copied' : <i className="fas fa-copy" />}</button>
                </div>
                {m.betterLineEnglish && m.betterLineEnglish !== m.betterLine && <div className="text-muted mt-1" style={{ fontSize: '0.78rem' }}>{m.betterLineEnglish}</div>}
              </div>
              <div className="d-flex align-items-center gap-2 mt-2" style={{ fontSize: '0.75rem' }}>
                <span className="text-muted">Was this useful?</span>
                <button className={`btn btn-sm py-0 px-2 ${voted[i] === true ? 'btn-success' : 'btn-outline-secondary'}`} onClick={() => vote(i, true)} aria-label="Useful">👍</button>
                <button className={`btn btn-sm py-0 px-2 ${voted[i] === false ? 'btn-danger' : 'btn-outline-secondary'}`} onClick={() => vote(i, false)} aria-label="Not useful or wrong">👎</button>
              </div>
            </div>
          ))}
          <div className="text-muted" style={{ fontSize: '0.72rem' }}>The recording has no speaker labels, so the AI may sometimes mix up who said what.</div>
        </div>
      )}

      {(a.playbookSteps || []).length > 0 && (
        <div className="mb-3">
          <div className="fw-semibold small mb-1"><i className="fas fa-list-check me-1" />Call steps</div>
          <ul className="list-unstyled small mb-0">
            {a.playbookSteps!.map((st, i) => {
              const k = STEP_ICON[st.status] || STEP_ICON.missed;
              return <li key={i} className="mb-1"><i className={`fas ${k.icon} ${k.cls} me-2`} aria-label={k.label} />{st.step}{st.note ? <span className="text-muted"> — {st.note}</span> : null}</li>;
            })}
          </ul>
        </div>
      )}

      {(a.strengths || []).length > 0 && (
        <div className="mb-3">
          <div className="fw-semibold small mb-1"><i className="fas fa-thumbs-up me-1 text-success" />What went well</div>
          <ul className="small text-muted mb-0" style={{ paddingLeft: 16 }}>
            {a.strengths!.map((x, i) => <li key={i}>{x.why}{x.quote ? <> — “{x.quote}”</> : null}</li>)}
          </ul>
        </div>
      )}

      {a.nextCall && (
        <div className="mb-3 small"><span className="fw-semibold"><i className="fas fa-phone me-1" />Next call, open with: </span>{a.nextCall}</div>
      )}

      <div className="mb-3">
        <div className="fw-semibold small mb-2">Scores</div>
        <div className="row g-2">
          {(Object.keys(SCORE_LABELS) as (keyof Scores)[]).map((k) => (
            <div className="col-6 col-md-4" key={k}>
              <div className="d-flex justify-content-between mb-1"><span style={{ fontSize: '0.75rem' }}>{SCORE_LABELS[k]}</span><span style={{ fontSize: '0.75rem' }}>{a.scores?.[k] ?? 0}</span></div>
              <div className="progress" style={{ height: 5 }}><div className="progress-bar" style={{ width: `${a.scores?.[k] ?? 0}%` }} /></div>
            </div>
          ))}
        </div>
      </div>

      {a.transcript && (
        <div>
          <div className="d-flex gap-2 mb-2">
            <button className="btn btn-sm btn-outline-secondary flex-fill" onClick={() => setShowT(showT === 'original' ? 'none' : 'original')}>
              <i className="fas fa-file-alt me-1" />{showT === 'original' ? 'Hide transcript' : 'Transcript'}
            </button>
            <button className="btn btn-sm btn-outline-secondary flex-fill" onClick={() => (showT === 'english' ? setShowT('none') : english())} disabled={translating}>
              {translating ? <><span className="spinner-border spinner-border-sm me-1" />Translating…</> : <><i className="fas fa-language me-1" />{showT === 'english' ? 'Hide English' : 'Translate to English'}</>}
            </button>
          </div>
          {err && <div className="alert alert-danger py-1 small">{err}</div>}
          {showT !== 'none' && (
            <div className="p-3 rounded bg-white border small" style={{ maxHeight: 320, overflowY: 'auto', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
              {showT === 'english' ? a.transcriptEnglish : a.transcript}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function SalesCallRecordingCard({ leadId }: Props) {
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState<string | null>(null);
  const [error, setError] = useState('');
  /** The institute switched the playbook coach on: offer "Re-coach" on calls analysed the old way. */
  const [coachOn, setCoachOn] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/sales-call-recordings?leadId=${leadId}`, { headers: getHeaders() });
      const data = await res.json();
      if (data.success) setRecordings(data.data);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [leadId]);

  useEffect(() => {
    fetch(`${API_BASE}/sales-playbook`, { headers: getHeaders() }).then((r) => r.json()).then((d) => setCoachOn(!!d?.data?.coachEnabled)).catch(() => {});
  }, []);

  const jump = (id: string, sec: number) => {
    const el = document.getElementById(`scr-audio-${id}`) as HTMLAudioElement | null;
    if (!el) return;
    el.currentTime = Math.max(0, sec - 2);
    void el.play().catch(() => {});
  };
  const setEnglish = (id: string, english: string) =>
    setRecordings((prev) => prev.map((r) => (r._id === id && r.analysis ? { ...r, analysis: { ...r.analysis, transcriptEnglish: english } } : r)));

  useEffect(() => {
    load();
    // Poll every 8s if any recording is processing
    pollRef.current = setInterval(() => {
      setRecordings((prev) => {
        if (prev.some((r) => r.status === 'processing' || r.status === 'uploaded')) {
          load();
        }
        return prev;
      });
    }, 8000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [load]);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Client-side size guard (100 MB)
    if (file.size > 100 * 1024 * 1024) {
      setError('File is too large (max 100 MB). Please compress or trim the recording.');
      if (fileRef.current) fileRef.current.value = '';
      return;
    }

    setUploading(true); setError('');
    try {
      const form = new FormData();
      form.append('audio', file);
      form.append('leadId', leadId);
      const res = await fetch(`${API_BASE}/sales-call-recordings`, {
        method: 'POST',
        headers: getHeaders(),
        body: form,
      });

      if (!res.ok) {
        if (res.status === 413) {
          setError('File is too large for the server. Ask your admin to increase nginx client_max_body_size.');
        } else {
          let msg = `Upload failed (HTTP ${res.status})`;
          try { const d = await res.json(); msg = d.message || msg; } catch { /* html error page */ }
          setError(msg);
        }
        return;
      }

      const data = await res.json();
      if (data.success) { await load(); }
      else setError(data.message || 'Upload failed');
    } catch (e: any) { setError(e.message); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const reanalyze = async (id: string) => {
    try {
      await fetch(`${API_BASE}/sales-call-recordings/${id}/reanalyze`, { method: 'POST', headers: getHeaders() });
      await load();
    } catch { /* silent */ }
  };

  const deleteRec = async (id: string) => {
    if (!window.confirm('Delete this recording?')) return;
    await fetch(`${API_BASE}/sales-call-recordings/${id}`, { method: 'DELETE', headers: getHeaders() });
    setRecordings((prev) => prev.filter((r) => r._id !== id));
    if (expanded === id) setExpanded(null);
  };

  const scoreColor = (v: number) => v >= 70 ? 'success' : v >= 45 ? 'warning' : 'danger';

  return (
    <div className="card mb-3">
      <div className="card-header d-flex align-items-center justify-content-between">
        <strong><i className="fas fa-phone-alt me-2 text-primary" />Sales Call Recordings</strong>
        <div>
          <input ref={fileRef} type="file" accept="audio/*,video/*" style={{ display: 'none' }} onChange={upload} />
          <button className="btn btn-sm btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? <><span className="spinner-border spinner-border-sm me-1" />Uploading…</> : <><i className="fas fa-upload me-1" />Upload Recording</>}
          </button>
        </div>
      </div>
      <div className="card-body p-0">
        {error && <div className="alert alert-danger m-3 mb-0">{error}</div>}
        {loading ? (
          <div className="text-center py-4"><div className="spinner-border text-primary" /></div>
        ) : recordings.length === 0 ? (
          <div className="text-center text-muted py-4">
            <i className="fas fa-microphone-slash fa-2x mb-2 opacity-25" />
            <p className="mb-0">No recordings yet. Upload a call recording for AI analysis.</p>
          </div>
        ) : (
          <div>
            {recordings.map((rec) => (
              <div key={rec._id} className="border-bottom">
                <div
                  className="d-flex align-items-center justify-content-between px-3 py-2 cursor-pointer"
                  onClick={() => setExpanded(expanded === rec._id ? null : rec._id)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="d-flex align-items-center gap-3">
                    <i className={`fas fa-chevron-${expanded === rec._id ? 'down' : 'right'} text-muted`} />
                    <div>
                      <div className="fw-semibold small">{rec.fileName}</div>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        {formatDuration(rec.durationSeconds)} • {formatBytes(rec.fileSize)} • {new Date(rec.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    {rec.analysis && <span className={`badge bg-${scoreColor(rec.analysis.qualityScore)}`}>{rec.analysis.qualityScore}/100</span>}
                    {statusBadge(rec.status, rec.processingProgress)}
                    {rec.status === 'failed' && (
                      <button className="btn btn-xs btn-outline-warning" style={{ padding: '2px 6px', fontSize: '0.75rem' }} onClick={(e) => { e.stopPropagation(); reanalyze(rec._id); }}>
                        <i className="fas fa-redo" />
                      </button>
                    )}
                    <button className="btn btn-xs btn-outline-danger" style={{ padding: '2px 6px', fontSize: '0.75rem' }} onClick={(e) => { e.stopPropagation(); deleteRec(rec._id); }}>
                      <i className="fas fa-trash" />
                    </button>
                  </div>
                </div>

                {rec.playUrl && (
                  <div className="px-3 pb-2" onClick={(e) => e.stopPropagation()}>
                    {/* preload="none": nothing is downloaded until someone presses play */}
                    <audio id={`scr-audio-${rec._id}`} controls preload="none" src={playSrc(rec.playUrl)} style={{ width: '100%', height: 36 }} aria-label={`Play ${rec.fileName}`}
                      onError={() => setError(`Could not play ${rec.fileName}. Reload the page and try again; if it still fails, the file may be missing on the server.`)} />
                  </div>
                )}

                {expanded === rec._id && rec.analysis && rec.analysis.version === 2 && (
                  <div className="px-3 pb-3 bg-light">
                    <CoachView rec={rec} onJump={(sec) => jump(rec._id, sec)} onTranslated={(t) => setEnglish(rec._id, t)} />
                  </div>
                )}

                {expanded === rec._id && rec.analysis && rec.analysis.version !== 2 && (
                  <div className="px-3 pb-3 bg-light">
                    {coachOn && rec.status === 'processed' && (
                      <div className="d-flex justify-content-between align-items-center p-2 mt-2 mb-2 rounded border bg-white small">
                        <span className="text-muted">This call was analysed before the sales playbook coach.</span>
                        <button className="btn btn-sm btn-primary" onClick={() => reanalyze(rec._id)}><i className="fas fa-wand-magic-sparkles me-1" />Re-coach with playbook</button>
                      </div>
                    )}
                    {/* Summary */}
                    <div className="mb-3">
                      <div className="fw-semibold small mb-1"><i className="fas fa-brain me-1" />AI Summary</div>
                      <p className="small mb-0 text-muted">{rec.analysis.summary}</p>
                    </div>

                    {/* Quality Score Breakdown */}
                    <div className="mb-3">
                      <div className="fw-semibold small mb-2">Quality Score Breakdown</div>
                      <div className="row g-2">
                        {(Object.keys(SCORE_LABELS) as (keyof Scores)[]).map((k) => (
                          <div className="col-6 col-md-4" key={k}>
                            <div className="d-flex justify-content-between mb-1">
                              <span style={{ fontSize: '0.75rem' }}>{SCORE_LABELS[k]}</span>
                              <span style={{ fontSize: '0.75rem' }} className={`text-${scoreColor(rec.analysis!.scores[k])}`}>{rec.analysis!.scores[k]}</span>
                            </div>
                            <div className="progress" style={{ height: 5 }}>
                              <div className={`progress-bar bg-${scoreColor(rec.analysis!.scores[k])}`} style={{ width: `${rec.analysis!.scores[k]}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Key Moments */}
                    {rec.analysis.keyMoments?.length > 0 && (
                      <div className="mb-3">
                        <div className="fw-semibold small mb-1"><i className="fas fa-star me-1 text-warning" />Key Moments</div>
                        <ul className="small text-muted mb-0" style={{ paddingLeft: 16 }}>
                          {rec.analysis.keyMoments.map((m, i) => <li key={i}>{m}</li>)}
                        </ul>
                      </div>
                    )}

                    {/* Coaching Tips */}
                    {rec.analysis.improvements?.length > 0 && (
                      <div className="mb-3">
                        <div className="fw-semibold small mb-1"><i className="fas fa-lightbulb me-1 text-info" />Coaching Tips</div>
                        <ul className="small text-muted mb-0" style={{ paddingLeft: 16 }}>
                          {rec.analysis.improvements.map((t, i) => <li key={i}>{t}</li>)}
                        </ul>
                      </div>
                    )}

                    {/* Meta */}
                    <div className="d-flex gap-3 flex-wrap mb-3">
                      <span className="badge bg-light text-dark border">Lead Interest: {rec.analysis.leadInterestLevel}</span>
                      <span className={`badge bg-${rec.analysis.sentimentOverall === 'positive' ? 'success' : rec.analysis.sentimentOverall === 'negative' ? 'danger' : 'secondary'}`}>Sentiment: {rec.analysis.sentimentOverall}</span>
                      {rec.analysis.wordsPerMinute > 0 && <span className="badge bg-light text-dark border">{rec.analysis.wordsPerMinute} WPM</span>}
                    </div>

                    {/* Transcript */}
                    {rec.analysis.transcript && (
                      <div>
                        <button
                          className="btn btn-sm btn-outline-secondary w-100 mb-2"
                          onClick={() => setShowTranscript(showTranscript === rec._id ? null : rec._id)}
                        >
                          <i className={`fas fa-file-alt me-1`} />
                          {showTranscript === rec._id ? 'Hide Transcript' : 'Show Full Transcript'}
                        </button>
                        {showTranscript === rec._id && (
                          <div
                            className="p-3 rounded bg-white border small"
                            style={{ maxHeight: 320, overflowY: 'auto', whiteSpace: 'pre-wrap', lineHeight: 1.6, fontFamily: 'inherit' }}
                          >
                            {rec.analysis.transcript}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {expanded === rec._id && rec.status === 'failed' && (
                  <div className="px-3 pb-3 bg-light">
                    <div className="alert alert-danger py-2 mb-0 small"><i className="fas fa-exclamation-triangle me-2" />{rec.errorMessage || 'Processing failed'}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
