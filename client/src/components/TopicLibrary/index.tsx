import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { topicLibraryApi, ApiError, LibraryKind, Tree, TrackRow, ModuleRow, TopicRow, SourceOption } from './topicLibraryApi';
import QuestionText from '../QuestionText';
import './TopicLibrary.css';

/**
 * The Topic Library tab, shared by Quizzes and Assignments.
 *
 * Everyone with the Topic Library sees CodeBegun's ready-made quiz (or assignment) for every topic
 * and can use it: "Use" makes the institute's own copy and opens Assign to Batches for it. The super
 * admin also builds the library here — courses, modules, topics — and sets each topic's quiz and
 * assignment from their own institute's.
 */

interface Props {
  kind: LibraryKind;
  /** Open Assign to Batches for the institute's copy. */
  onAssign: (id: string, title: string) => void;
  /** Open the institute's copy in its editor. */
  onOpen: (id: string) => void;
  /** The parent's own list changed (a copy was made or updated). */
  onChanged?: () => void;
}

const TRACK_KEY = 'cb:topic-library:track';
const noun = (k: LibraryKind) => (k === 'quiz' ? 'quiz' : 'assignment');
const aNoun = (k: LibraryKind) => (k === 'quiz' ? 'a quiz' : 'an assignment');
const TYPE_LABEL: Record<string, string> = { coding: 'Coding', web: 'Web page', sql: 'SQL', mcq: 'MCQ', theory: 'Written', project: 'Project', file_upload: 'File upload' };
const AUDIENCE_LABEL: Record<string, string> = { lms: 'LMS', careerpilot: 'CareerPilot', all: 'LMS + CareerPilot' };

const TopicLibraryPanel: React.FC<Props> = ({ kind, onAssign, onOpen, onChanged }) => {
  const [tree, setTree] = useState<Tree | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [trackId, setTrackIdState] = useState<string>(() => { try { return localStorage.getItem(TRACK_KEY) || ''; } catch { return ''; } });
  const [search, setSearch] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState<{ topic: TopicRow; data: any | null } | null>(null);
  const [picker, setPicker] = useState<TopicRow | null>(null);
  const [form, setForm] = useState<NodeFormState | null>(null);
  const [menu, setMenu] = useState('');

  const setTrackId = (id: string) => { setTrackIdState(id); try { localStorage.setItem(TRACK_KEY, id); } catch { /* private window */ } };
  const say = (type: 'ok' | 'err', text: string) => { setToast({ type, text }); window.setTimeout(() => setToast(null), 4500); };

  const load = useCallback(async () => {
    try {
      setError('');
      const t = await topicLibraryApi.tree();
      setTree(t);
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 403) setDenied(true);
      else setError(e.message);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const close = () => setMenu('');
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const track: TrackRow | undefined = useMemo(() => {
    if (!tree?.tracks.length) return undefined;
    return tree.tracks.find((t) => t._id === trackId) || tree.tracks[0];
  }, [tree, trackId]);

  const modules: ModuleRow[] = useMemo(() => {
    if (!track) return [];
    const q = search.trim().toLowerCase();
    if (!q) return track.modules;
    return track.modules
      .map((m) => ({ ...m, topics: m.topics.filter((t) => t.title.toLowerCase().includes(q) || m.title.toLowerCase().includes(q)) }))
      .filter((m) => m.topics.length);
  }, [track, search]);

  const canManage = !!tree?.canManage;
  const itemOf = (t: TopicRow) => (kind === 'quiz' ? t.quiz : t.assignment);
  const mineOf = (t: TopicRow) => (kind === 'quiz' ? t.myQuiz : t.myAssignment);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setMenu('');
    try { await fn(); } catch (e: any) { say('err', e.message || 'Something went wrong'); } finally { setBusy(''); }
  };

  const copyTopic = (t: TopicRow, fresh = false) => run(`use:${t._id}`, async () => {
    const r = await topicLibraryApi.use(t._id, kind, fresh);
    await load(); onChanged?.();
    say('ok', r.created ? `Added "${r.title}" to your ${kind === 'quiz' ? 'quizzes' : 'assignments'}. Now choose the batches.` : `Opening your copy of "${r.title}".`);
    onAssign(r.id, r.title);
  });

  const pull = (t: TopicRow) => run(`pull:${t._id}`, async () => {
    const mine = mineOf(t); if (!mine) return;
    if (!window.confirm(`Bring your copy of "${t.title}" up to the latest library version?\n\nIts questions and content are replaced with the new version. Its batches and schedule stay. Results students already have are kept.`)) return;
    await topicLibraryApi.pull(kind, mine.id);
    await load(); onChanged?.();
    say('ok', 'Your copy is up to date.');
  });

  const openPreview = (t: TopicRow) => {
    setPreview({ topic: t, data: null });
    topicLibraryApi.preview(t._id, kind).then((data) => setPreview({ topic: t, data })).catch((e) => { setPreview(null); say('err', e.message); });
  };

  // ── manage ──
  const move = (id: string, dir: 'up' | 'down') => run(`move:${id}`, async () => { await topicLibraryApi.moveNode(id, dir); await load(); });
  const remove = (id: string, what: string, title: string) => run(`del:${id}`, async () => {
    const extra = what === 'course' ? '\n\nEvery module, topic, quiz and assignment in it is removed from the library.' : what === 'module' ? '\n\nEvery topic in it, with its quiz and assignment, is removed from the library.' : '\n\nIts quiz and assignment are removed from the library.';
    if (!window.confirm(`Delete the ${what} "${title}"?${extra}\n\nInstitutes keep the copies they already made.`)) return;
    await topicLibraryApi.deleteNode(id); await load(); say('ok', `Deleted "${title}".`);
  });
  const setPublished = (id: string, status: 'draft' | 'published') => run(`pub:${id}`, async () => { await topicLibraryApi.updateNode(id, { status }); await load(); });
  const detach = (t: TopicRow) => run(`detach:${t._id}`, async () => {
    if (!window.confirm(`Remove the ${noun(kind)} from "${t.title}"?\n\nInstitutes keep the copies they already made.`)) return;
    await topicLibraryApi.detach(t._id, kind); await load();
  });
  const publishMine = (t: TopicRow) => run(`attach:${t._id}`, async () => {
    const mine = mineOf(t); if (!mine) return;
    if (!window.confirm(`Replace the library ${noun(kind)} of "${t.title}" with your copy?\n\nInstitutes that use it will see "Update available".`)) return;
    const r = await topicLibraryApi.attach(t._id, kind, mine.id);
    await load(); say('ok', `Library updated to version ${r.version}.`);
  });

  if (loading) return <div className="tlib"><div className="tlib-empty">Loading the Topic Library…</div></div>;
  if (denied) return <div className="tlib"><div className="tlib-empty"><b>The Topic Library isn’t switched on for your role.</b><br />Ask your admin to give your role “Topic Library” in Roles.</div></div>;

  const totalTopics = track?.counts.topics || 0;
  const covered = track ? (kind === 'quiz' ? track.counts.quizzes : track.counts.assignments) : 0;

  return (
    <div className="tlib">
      {toast && <div className={`tlib-toast ${toast.type}`} role="status">{toast.text}</div>}
      {error && <div className="tlib-error">{error} <button onClick={load}>Try again</button></div>}

      <div className="tlib-intro">
        <div>
          <h3>Ready-made {kind === 'quiz' ? 'quizzes' : 'assignments'} for every topic</h3>
          <p>Pick a topic and press <b>Use</b>. You get your own copy in your {kind === 'quiz' ? 'quizzes' : 'assignments'} list, ready to assign to batches and change as you like.</p>
        </div>
        {canManage && (
          <button className="tlib-btn primary" onClick={() => setForm({ mode: 'create', kind: 'track' })}>＋ New course</button>
        )}
      </div>

      {!tree?.tracks.length ? (
        <div className="tlib-empty">
          {canManage
            ? <><b>No courses yet.</b><br />Create a course, add its modules and topics, then set a quiz and an assignment for each topic.</>
            : <><b>Nothing here yet.</b><br />CodeBegun is adding ready-made quizzes and assignments for every topic. Check back soon.</>}
        </div>
      ) : (
        <>
          <div className="tlib-tracks" role="tablist" aria-label="Courses">
            {tree.tracks.map((t) => (
              <button key={t._id} role="tab" aria-selected={track?._id === t._id} className={`tlib-track ${track?._id === t._id ? 'on' : ''}`} onClick={() => setTrackId(t._id)}>
                <span className="tlib-track-icon" aria-hidden>{t.icon || '📘'}</span>
                <span className="tlib-track-text">
                  <b>{t.title}{t.status === 'draft' && <em className="tlib-chip draft">Draft</em>}</b>
                  <small>{t.counts.topics} topics · {kind === 'quiz' ? t.counts.quizzes : t.counts.assignments} {kind === 'quiz' ? 'quizzes' : 'assignments'}</small>
                </span>
              </button>
            ))}
          </div>

          {track && (
            <div className="tlib-head">
              <div className="tlib-head-main">
                <div className="tlib-head-title">
                  <h4>{track.icon || '📘'} {track.title}</h4>
                  <span className="tlib-chip">{AUDIENCE_LABEL[track.audience] || 'LMS'}</span>
                </div>
                {track.description && <p>{track.description}</p>}
                <div className="tlib-progress" title={`${covered} of ${totalTopics} topics have ${aNoun(kind)}`}>
                  <div className="tlib-progress-bar"><span style={{ width: `${totalTopics ? Math.round((covered / totalTopics) * 100) : 0}%` }} /></div>
                  <small>{covered} of {totalTopics} topics have {aNoun(kind)}</small>
                </div>
              </div>
              <div className="tlib-head-side">
                <input className="tlib-search" type="search" placeholder="Search topics" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search topics" />
                {canManage && (
                  <div className="tlib-manage-row">
                    <button className="tlib-btn" onClick={() => setForm({ mode: 'create', kind: 'module', trackId: track._id })}>＋ Module</button>
                    <button className="tlib-btn" onClick={() => setForm({ mode: 'edit', kind: 'track', node: track })}>Edit</button>
                    {track.status === 'draft'
                      ? <button className="tlib-btn ok" disabled={busy === `pub:${track._id}`} onClick={() => setPublished(track._id, 'published')}>Publish</button>
                      : <button className="tlib-btn" disabled={busy === `pub:${track._id}`} onClick={() => setPublished(track._id, 'draft')}>Unpublish</button>}
                    <button className="tlib-btn danger" onClick={() => remove(track._id, 'course', track.title)}>Delete</button>
                  </div>
                )}
              </div>
            </div>
          )}

          {track && !track.modules.length && (
            <div className="tlib-empty">{canManage ? <>This course has no modules yet. Press <b>＋ Module</b> to add the first one.</> : 'No topics in this course yet.'}</div>
          )}
          {track && !!track.modules.length && !modules.length && <div className="tlib-empty">No topic matches “{search}”.</div>}

          {modules.map((m, mi) => {
            const isOpen = !closed.has(m._id) || !!search;
            return (
              <section key={m._id} className="tlib-module">
                <div className="tlib-module-head">
                  <button className="tlib-module-toggle" aria-expanded={isOpen} onClick={() => setClosed((s) => { const n = new Set(s); if (n.has(m._id)) n.delete(m._id); else n.add(m._id); return n; })}>
                    <span className="tlib-module-n">{String(mi + 1).padStart(2, '0')}</span>
                    <span className="tlib-module-title">{m.title}</span>
                    <span className="tlib-module-count">{m.topics.length} topic{m.topics.length === 1 ? '' : 's'}</span>
                    <span className={`tlib-chev ${isOpen ? 'open' : ''}`} aria-hidden>▾</span>
                  </button>
                  {canManage && (
                    <div className="tlib-manage-row">
                      <button className="tlib-btn sm" onClick={() => setForm({ mode: 'create', kind: 'topic', trackId: track!._id, moduleId: m._id })}>＋ Topic</button>
                      <Menu id={`m:${m._id}`} open={menu} setOpen={setMenu} items={[
                        { label: 'Rename', onClick: () => setForm({ mode: 'edit', kind: 'module', node: m }) },
                        { label: 'Move up', onClick: () => move(m._id, 'up') },
                        { label: 'Move down', onClick: () => move(m._id, 'down') },
                        { label: 'Delete module', danger: true, onClick: () => remove(m._id, 'module', m.title) },
                      ]} />
                    </div>
                  )}
                </div>

                {isOpen && (
                  <ul className="tlib-topics">
                    {!m.topics.length && <li className="tlib-topic-empty">{canManage ? 'No topics yet — press ＋ Topic.' : 'No topics yet.'}</li>}
                    {m.topics.map((t, ti) => {
                      const item = itemOf(t); const mine = mineOf(t);
                      return (
                        <li key={t._id} className={`tlib-topic ${item ? '' : 'missing'}`}>
                          <span className="tlib-topic-n">{mi + 1}.{ti + 1}</span>
                          <div className="tlib-topic-main">
                            <div className="tlib-topic-title">
                              {t.title}
                              {t.status === 'draft' && <em className="tlib-chip draft">Draft</em>}
                            </div>
                            <div className="tlib-topic-meta">
                              {item ? (kind === 'quiz'
                                ? <>{(item as any).questions} questions · {(item as any).marks} marks · {(item as any).minutes} min</>
                                : <>{TYPE_LABEL[(item as any).type] || (item as any).type} · {(item as any).difficulty} · {(item as any).points} points{(item as any).testCases ? ` · ${(item as any).testCases} test cases` : ''}</>)
                                : <span className="tlib-muted">No {noun(kind)} yet</span>}
                              {mine && !mine.updateAvailable && <span className="tlib-chip ok">✓ In your {kind === 'quiz' ? 'quizzes' : 'assignments'}</span>}
                              {mine?.updateAvailable && <span className="tlib-chip warn">Update available</span>}
                            </div>
                          </div>
                          <div className="tlib-topic-actions">
                            {item && <button className="tlib-btn sm ghost" onClick={() => openPreview(t)}>Preview</button>}
                            {item && !mine && (
                              <button className="tlib-btn sm primary" disabled={busy === `use:${t._id}`} onClick={() => copyTopic(t)}>{busy === `use:${t._id}` ? 'Copying…' : 'Use'}</button>
                            )}
                            {item && mine && (
                              <>
                                {mine.updateAvailable && <button className="tlib-btn sm warn" disabled={busy === `pull:${t._id}`} onClick={() => pull(t)}>Get update</button>}
                                <button className="tlib-btn sm primary" onClick={() => onAssign(mine.id, mine.title)}>Assign</button>
                              </>
                            )}
                            {!item && canManage && <button className="tlib-btn sm" onClick={() => setPicker(t)}>Set {noun(kind)}</button>}
                            {(mine || canManage) && (
                              <Menu id={`t:${t._id}`} open={menu} setOpen={setMenu} items={[
                                ...(mine ? [{ label: `Open my copy`, onClick: () => onOpen(mine.id) }] : []),
                                ...(mine ? [{ label: 'Make another copy', onClick: () => copyTopic(t, true) }] : []),
                                ...(canManage ? [
                                  { divider: true, label: '' },
                                  { label: item ? `Replace ${noun(kind)} from my ${kind === 'quiz' ? 'quizzes' : 'assignments'}…` : `Set ${noun(kind)} from my ${kind === 'quiz' ? 'quizzes' : 'assignments'}…`, onClick: () => setPicker(t) },
                                  ...(mine && item ? [{ label: 'Publish my edited copy to the library', onClick: () => publishMine(t) }] : []),
                                  ...(item ? [{ label: `Remove ${noun(kind)}`, onClick: () => detach(t) }] : []),
                                  { label: 'Edit topic', onClick: () => setForm({ mode: 'edit', kind: 'topic', node: t }) },
                                  { label: t.status === 'draft' ? 'Publish topic' : 'Unpublish topic', onClick: () => setPublished(t._id, t.status === 'draft' ? 'published' : 'draft') },
                                  { label: 'Move up', onClick: () => move(t._id, 'up') },
                                  { label: 'Move down', onClick: () => move(t._id, 'down') },
                                  { label: 'Delete topic', danger: true, onClick: () => remove(t._id, 'topic', t.title) },
                                ] : []),
                              ]} />
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </>
      )}

      {preview && <PreviewModal kind={kind} topic={preview.topic} data={preview.data} onClose={() => setPreview(null)}
        onUse={itemOf(preview.topic) ? () => { const t = preview.topic; setPreview(null); const mine = mineOf(t); if (mine) onAssign(mine.id, mine.title); else copyTopic(t); } : undefined}
        usedLabel={mineOf(preview.topic) ? 'Assign my copy' : 'Use this'} />}
      {picker && <PickerModal kind={kind} topic={picker} onClose={() => setPicker(null)} onPicked={async (src) => {
        const t = picker; setPicker(null);
        await run(`attach:${t._id}`, async () => { const r = await topicLibraryApi.attach(t._id, kind, src.id); await load(); say('ok', `"${t.title}" now has its ${noun(kind)} (version ${r.version}).`); });
      }} />}
      {form && <NodeForm state={form} onClose={() => setForm(null)} onSaved={async (msg, newTrackId) => { setForm(null); if (newTrackId) setTrackId(newTrackId); await load(); say('ok', msg); }} />}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────

interface MenuItem { label: string; onClick?: () => void; danger?: boolean; divider?: boolean }
const Menu: React.FC<{ id: string; open: string; setOpen: (v: string) => void; items: MenuItem[] }> = ({ id, open, setOpen, items }) => {
  const list = items.filter((i, k) => !(i.divider && (k === 0 || k === items.length - 1)));
  if (!list.length) return null;
  return (
    <div className="tlib-menu" onClick={(e) => e.stopPropagation()}>
      <button className="tlib-btn sm ghost tlib-menu-btn" aria-label="More actions" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)}>⋯</button>
      {open === id && (
        <div className="tlib-menu-list" role="menu">
          {list.map((i, k) => i.divider ? <hr key={k} /> : (
            <button key={k} role="menuitem" className={i.danger ? 'danger' : ''} onClick={() => { setOpen(''); i.onClick?.(); }}>{i.label}</button>
          ))}
        </div>
      )}
    </div>
  );
};

const Modal: React.FC<{ title: string; sub?: string; onClose: () => void; wide?: boolean; footer?: React.ReactNode; children: React.ReactNode }> = ({ title, sub, onClose, wide, footer, children }) => {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="tlib-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`tlib-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="tlib-modal-head">
          <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
          <button className="tlib-x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="tlib-modal-body">{children}</div>
        {footer && <div className="tlib-modal-foot">{footer}</div>}
      </div>
    </div>
  );
};

const optText = (o: any) => (typeof o === 'string' ? o : o?.text || '');
const isRight = (q: any, o: any, i: number) => {
  if (o && typeof o === 'object' && o.isCorrect) return true;
  const answers: string[] = (q.correctAnswers || []).map(String);
  if (answers.includes(optText(o))) return true;
  return !(q.options || []).some((x: any) => x && typeof x === 'object' && x.isCorrect) && answers.includes(String(i)) && !(q.options || []).map(optText).some((t: string) => answers.includes(t));
};

const PreviewModal: React.FC<{ kind: LibraryKind; topic: TopicRow; data: any | null; onClose: () => void; onUse?: () => void; usedLabel: string }> = ({ kind, topic, data, onClose, onUse, usedLabel }) => {
  const footer = <><button className="tlib-btn" onClick={onClose}>Close</button>{onUse && <button className="tlib-btn primary" onClick={onUse}>{usedLabel}</button>}</>;
  if (!data) return <Modal title={topic.title} onClose={onClose} wide footer={footer}><div className="tlib-empty">Loading…</div></Modal>;
  if (kind === 'quiz') {
    const quiz = data.quiz; const qs: any[] = data.questions || [];
    return (
      <Modal title={quiz.title} sub={`${topic.title} · ${qs.length} questions · ${quiz.totalMarks} marks · ${quiz.totalTime} min`} onClose={onClose} wide footer={footer}>
        {quiz.description && <p className="tlib-desc">{quiz.description}</p>}
        <ol className="tlib-qlist">
          {qs.map((q, i) => (
            <li key={q._id || i}>
              <div className="tlib-q-head"><span className={`tlib-chip lvl-${q.difficultyLevel || 'medium'}`}>{q.difficultyLevel || 'medium'}</span><span className="tlib-muted">{q.marks} mark{q.marks === 1 ? '' : 's'}</span></div>
              <div className="tlib-q-text"><QuestionText text={q.question} /></div>
              {q.description && <pre className="tlib-code">{q.description}</pre>}
              {!!(q.options || []).length && (
                <ul className="tlib-opts">
                  {(q.options || []).map((o: any, k: number) => (
                    <li key={k} className={isRight(q, o, k) ? 'right' : ''}>{isRight(q, o, k) ? '✓ ' : ''}{optText(o)}</li>
                  ))}
                </ul>
              )}
              {q.type === 'short_answer' && q.correctAnswerText && <div className="tlib-answer">Answer: {q.correctAnswerText}</div>}
              {q.explanation && <div className="tlib-expl"><b>Why:</b> {q.explanation}</div>}
            </li>
          ))}
        </ol>
      </Modal>
    );
  }
  const a = data.assignment;
  const visibleTests = (a.testCases || []).filter((t: any) => !t.isHidden);
  return (
    <Modal title={a.title} sub={`${topic.title} · ${TYPE_LABEL[a.type] || a.type} · ${a.difficulty} · ${a.totalPoints} points`} onClose={onClose} wide footer={footer}>
      {a.description && <div className="tlib-section"><h5>Task</h5><div className="tlib-desc pre">{stripHtml(a.description)}</div></div>}
      {a.instructions && <div className="tlib-section"><h5>Instructions</h5><div className="tlib-desc pre">{stripHtml(a.instructions)}</div></div>}
      {a.web?.brief && <div className="tlib-section"><h5>Design brief</h5><div className="tlib-desc pre">{stripHtml(a.web.brief)}</div></div>}
      {!!(a.web?.requirements || []).length && (
        <div className="tlib-section"><h5>Checklist ({a.web.requirements.length})</h5><ul className="tlib-bullets">{a.web.requirements.map((r: any) => <li key={r.id}>{r.text} <span className="tlib-muted">· {r.points} pt</span></li>)}</ul></div>
      )}
      {!!(a.testCases || []).length && (
        <div className="tlib-section">
          <h5>Test cases ({a.testCases.length}{a.testCases.length > visibleTests.length ? `, ${a.testCases.length - visibleTests.length} hidden from students` : ''})</h5>
          <div className="tlib-tests">
            {a.testCases.slice(0, 6).map((t: any, i: number) => (
              <div key={i} className="tlib-test"><div><small>Input</small><pre>{t.input || '(none)'}</pre></div><div><small>Expected output</small><pre>{t.expectedOutput}</pre></div>{t.isHidden && <em className="tlib-chip">Hidden</em>}</div>
            ))}
          </div>
        </div>
      )}
      {!!(a.rubric || []).length && (
        <div className="tlib-section"><h5>Marking rubric</h5><ul className="tlib-bullets">{a.rubric.map((r: any, i: number) => <li key={i}><b>{r.criterion}</b> — {r.description} <span className="tlib-muted">· {r.maxPoints} pts</span></li>)}</ul></div>
      )}
      {!!(a.starterCode || []).length && (
        <div className="tlib-section"><h5>Starter code ({a.starterCode.map((s: any) => s.language).join(', ')})</h5><pre className="tlib-code">{a.starterCode[0].code}</pre></div>
      )}
    </Modal>
  );
};

const stripHtml = (s: string) => {
  if (!/<[a-z][\s\S]*>/i.test(s || '')) return s;
  const d = document.createElement('div'); d.innerHTML = s;
  d.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
  d.querySelectorAll('p,li,h1,h2,h3,h4,div').forEach((b) => b.append('\n'));
  return (d.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
};

const PickerModal: React.FC<{ kind: LibraryKind; topic: TopicRow; onClose: () => void; onPicked: (s: SourceOption) => void }> = ({ kind, topic, onClose, onPicked }) => {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SourceOption[] | null>(null);
  const [err, setErr] = useState('');
  const timer = useRef<number>();
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      topicLibraryApi.sourceOptions(kind, q).then(setRows).catch((e) => setErr(e.message));
    }, q ? 250 : 0);
    return () => window.clearTimeout(timer.current);
  }, [q, kind]);
  return (
    <Modal title={`Set the ${noun(kind)} for “${topic.title}”`} sub={`Pick one of your institute’s ${kind === 'quiz' ? 'quizzes' : 'assignments'}. A copy goes into the library; editing yours later does not change the library until you set it again.`} onClose={onClose}>
      <input className="tlib-search full" autoFocus type="search" placeholder={`Search your ${kind === 'quiz' ? 'quizzes' : 'assignments'}`} value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <div className="tlib-error">{err}</div>}
      {!rows ? <div className="tlib-empty">Loading…</div> : !rows.length ? <div className="tlib-empty">Nothing found.</div> : (
        <ul className="tlib-pick">
          {rows.map((r) => (
            <li key={r.id}><button onClick={() => onPicked(r)}><b>{r.title}</b><small>{r.detail}{r.fromLibrary ? ' · a library copy' : ''}</small></button></li>
          ))}
        </ul>
      )}
    </Modal>
  );
};

type NodeFormState =
  | { mode: 'create'; kind: 'track' | 'module' | 'topic'; trackId?: string; moduleId?: string }
  | { mode: 'edit'; kind: 'track' | 'module' | 'topic'; node: any };

const KIND_LABEL = { track: 'course', module: 'module', topic: 'topic' } as const;

const NodeForm: React.FC<{ state: NodeFormState; onClose: () => void; onSaved: (msg: string, newTrackId?: string) => void }> = ({ state, onClose, onSaved }) => {
  const n: any = state.mode === 'edit' ? state.node : {};
  const [title, setTitle] = useState(n.title || '');
  const [description, setDescription] = useState(n.description || '');
  const [icon, setIcon] = useState(n.icon || (state.kind === 'track' ? '📘' : ''));
  const [audience, setAudience] = useState(n.audience || 'all');
  const [status, setStatus] = useState(n.status || (state.kind === 'topic' ? 'published' : 'draft'));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const label = KIND_LABEL[state.kind];

  const save = async () => {
    if (!title.trim()) { setErr(`Give the ${label} a name.`); return; }
    setSaving(true); setErr('');
    try {
      const body: any = { title, description };
      if (state.kind === 'track') Object.assign(body, { icon, audience, status });
      if (state.kind === 'topic') body.status = status;
      if (state.mode === 'create') {
        const doc = await topicLibraryApi.createNode({ ...body, kind: state.kind, trackId: state.trackId, moduleId: state.moduleId });
        onSaved(`Added the ${label} “${title}”.`, state.kind === 'track' ? String(doc._id) : undefined);
      } else {
        await topicLibraryApi.updateNode(n._id, body);
        onSaved(`Saved “${title}”.`);
      }
    } catch (e: any) { setErr(e.message); setSaving(false); }
  };

  return (
    <Modal title={state.mode === 'create' ? `New ${label}` : `Edit ${label}`} onClose={onClose}
      footer={<><button className="tlib-btn" onClick={onClose}>Cancel</button><button className="tlib-btn primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button></>}>
      <div className="tlib-form">
        <label>Name<input autoFocus value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder={state.kind === 'track' ? 'Java Full Stack' : state.kind === 'module' ? 'Core Java' : 'OOP – Inheritance'} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} /></label>
        <label>Description <span className="tlib-muted">(optional)</span><textarea rows={3} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} /></label>
        {state.kind === 'track' && (
          <div className="tlib-form-row">
            <label>Icon<input value={icon} maxLength={4} onChange={(e) => setIcon(e.target.value)} /></label>
            <label>For<select value={audience} onChange={(e) => setAudience(e.target.value)}><option value="all">LMS + CareerPilot</option><option value="lms">LMS</option><option value="careerpilot">CareerPilot</option></select></label>
          </div>
        )}
        {state.kind !== 'module' && (
          <label className="tlib-check"><input type="checkbox" checked={status === 'published'} onChange={(e) => setStatus(e.target.checked ? 'published' : 'draft')} /> Published — institutes can see it{state.kind === 'track' ? '' : ' (when its course is published)'}</label>
        )}
        {err && <div className="tlib-error">{err}</div>}
      </div>
    </Modal>
  );
};

export default TopicLibraryPanel;
