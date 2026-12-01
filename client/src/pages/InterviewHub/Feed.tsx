import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { interviewHubApi, ExpCard, ROUND_OPTIONS } from '../../api/interviewHubApi';
import {
  CompanyLogo, OutcomePill, StatusPillHub, DifficultyTag, ModeIcon, MODE_LABEL,
  cleanRoundNames, fmtInterviewDate, prettyCompany, useHubBase,
} from './parts';
import '../ProblemBank/ProblemBank.css';
import './hub.css';
import './feed.css';

/**
 * Interview Experiences — what candidates were actually asked, company by company. The pool
 * is shared across institutes; anyone who interviewed can add to it.
 *
 * Layout (2026-12-01 redesign): a navy header with the figures, any "please share your
 * interview" requests as an action card, then the list (wide rows, easy to scan) beside a
 * companies panel that filters the list. On phones the companies become a chip row.
 */

type Company = { slug: string; name: string; count: number; offers: number; lastInterviewedOn: string };

const ExperienceRow: React.FC<{ e: ExpCard; onOpen: () => void; showStatus?: boolean }> = ({ e, onOpen, showStatus }) => {
  const date = fmtInterviewDate(e.interviewedOn);
  const rounds = cleanRoundNames(e.rounds);
  const co = prettyCompany(e.companyName);
  return (
    <article className="ief-row" onClick={onOpen} role="button" tabIndex={0}
      onKeyDown={(k) => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); onOpen(); } }}
      aria-label={`${co}, ${e.role || 'role not given'}`}>
      <CompanyLogo name={co} size={52} />
      <div className="ief-row-main">
        <div className="ief-row-top">
          <div className="ief-row-title">
            <h3>{co}</h3>
            <span className="ief-role">{e.role || 'Role not given'}</span>
          </div>
          {showStatus && e.status ? <StatusPillHub s={e.status} /> : <OutcomePill o={e.outcome} />}
        </div>

        <div className="ief-meta">
          <span><i className="bi bi-calendar3" aria-hidden="true" /> {date || 'Date not given'}</span>
          <span><i className="bi bi-question-circle" aria-hidden="true" /> {e.questionCount ? `${e.questionCount} question${e.questionCount === 1 ? '' : 's'}` : 'No questions listed'}</span>
          {rounds.length > 0 && <span><i className="bi bi-signpost-split" aria-hidden="true" /> {rounds.length} round{rounds.length === 1 ? '' : 's'}</span>}
          <span><ModeIcon mode={e.captureMode} recording={e.hasRecording} /> {MODE_LABEL[e.captureMode] || 'Written'}</span>
          <DifficultyTag d={e.difficultyFelt} />
        </div>

        {rounds.length > 0 ? (
          <ol className="ief-rounds" aria-label="Rounds">
            {rounds.slice(0, 4).map((r, i) => <li key={i}><b>{i + 1}</b>{r}</li>)}
            {rounds.length > 4 && <li className="more">+{rounds.length - 4} more</li>}
          </ol>
        ) : <div className="ief-rounds none"><i className="bi bi-signpost-split" aria-hidden="true" /> Rounds not recorded</div>}

        {e.tips && <p className="ief-tip"><i className="bi bi-lightbulb" aria-hidden="true" /><span>{e.tips}</span></p>}
        {showStatus && e.status === 'rejected' && e.reviewNote && <div className="ief-review"><i className="bi bi-chat-left-text" aria-hidden="true" /> {e.reviewNote}</div>}

        <div className="ief-row-foot">
          <span className="ief-by"><i className="bi bi-person-circle" aria-hidden="true" /> {e.by}{e.otherInstitute ? ' · another institute' : ''}</span>
          <span className="ief-read">{showStatus && e.status !== 'published' ? 'Open' : 'Read experience'} <i className="bi bi-arrow-right" aria-hidden="true" /></span>
        </div>
      </div>
    </article>
  );
};

const RowSkeletons: React.FC<{ n?: number }> = ({ n = 4 }) => (
  <div className="ief-list" aria-busy="true" aria-label="Loading">
    {Array.from({ length: n }).map((_, i) => (
      <div key={i} className="ief-row sk">
        <span className="ief-sk logo" />
        <div className="ief-row-main"><span className="ief-sk w40" /><span className="ief-sk w70" /><span className="ief-sk w90" /></div>
      </div>
    ))}
  </div>
);

const Feed: React.FC = () => {
  const nav = useNavigate();
  const base = useHubBase();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') === 'mine' ? 'mine' : 'all';
  const [q, setQ] = useState(sp.get('q') || '');
  const [company, setCompany] = useState(sp.get('company') || '');
  const [outcome, setOutcome] = useState('');
  const [round, setRound] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Awaited<ReturnType<typeof interviewHubApi.feed>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [mine, setMine] = useState<Awaited<ReturnType<typeof interviewHubApi.mine>> | null>(null);
  const [err, setErr] = useState('');
  const [allCompanies, setAllCompanies] = useState(false);

  const load = useCallback(() => {
    setErr(''); setLoading(true);
    interviewHubApi.feed({ company: company || undefined, q: q || undefined, outcome: outcome || undefined, round: round || undefined, page })
      .then(setData).catch((e) => setErr(e?.response?.data?.message || 'Could not load experiences.'))
      .finally(() => setLoading(false));
  }, [company, q, outcome, round, page]);
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { interviewHubApi.mine().then(setMine).catch(() => undefined); }, []);

  const invites = mine?.invites || [];
  const setTab = (t: string) => { const n = new URLSearchParams(sp); if (t === 'all') n.delete('tab'); else n.set('tab', t); setSp(n); };
  const filtered = !!(q || round || outcome || company);
  const clearFilters = () => { setQ(''); setRound(''); setOutcome(''); setCompany(''); setPage(0); };
  const pickCompany = (slug: string) => { setCompany(slug === company ? '' : slug); setPage(0); if (tab !== 'all') setTab('all'); };

  // The company list is never filtered, so the figures stay the same while searching.
  const companies: Company[] = useMemo(() => [...(data?.companies || [])].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)), [data]);
  const stats = useMemo(() => ({
    reports: companies.reduce((n, c) => n + c.count, 0), companies: companies.length, offers: companies.reduce((n, c) => n + (c.offers || 0), 0),
  }), [companies]);
  const companyName = companies.find((c) => c.slug === company)?.name || company;
  const shownCompanies = allCompanies ? companies : companies.slice(0, 8);

  const share = (extra = '') => nav(`${base}/share${extra}`);

  return (
    <div className="pb-root ih-cb ief">
      <div className="pb-page ief-page">
        {/* ── Header ─────────────────────────────────────────────── */}
        <section className="ief-hero">
          <div className="ief-hero-copy">
            <span className="ief-eyebrow"><i className="bi bi-people-fill" aria-hidden="true" /> Real interviews, shared by students</span>
            <h1>Interview Experiences</h1>
            <p>See what each company actually asked, round by round, before you walk in. After your interview, share yours so the next batch is ready.</p>
            <div className="ief-hero-actions">
              <button className="ief-btn light" onClick={() => share()}><i className="bi bi-mic-fill" aria-hidden="true" /> Share your interview</button>
              <button className="ief-btn ghost" onClick={() => document.getElementById('ief-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                <i className="bi bi-search" aria-hidden="true" /> Browse experiences
              </button>
            </div>
          </div>
          <dl className="ief-stats">
            <div><dt><i className="bi bi-chat-quote" aria-hidden="true" /> Experiences</dt><dd>{data ? stats.reports : '—'}</dd></div>
            <div><dt><i className="bi bi-buildings" aria-hidden="true" /> Companies</dt><dd>{data ? stats.companies : '—'}</dd></div>
            <div><dt><i className="bi bi-patch-check" aria-hidden="true" /> Offers reported</dt><dd>{data ? stats.offers : '—'}</dd></div>
          </dl>
        </section>

        {/* ── Requests to share ──────────────────────────────────── */}
        {invites.map((i) => (
          <div key={i.id} className="ief-invite" role="region" aria-label={`Share your ${i.companyName} interview`}>
            <CompanyLogo name={prettyCompany(i.companyName)} size={48} />
            <div className="ief-invite-txt">
              <span className="ief-tag"><i className="bi bi-bell-fill" aria-hidden="true" /> Your placement team asked</span>
              <b>Share your {prettyCompany(i.companyName)} interview{i.role ? ` (${i.role})` : ''}</b>
              <span>{i.message || 'Tell the next batch what you were asked, round by round. A voice note takes about five minutes.'}</span>
            </div>
            <button className="ief-btn primary" onClick={() => share(`?invite=${i.id}`)}><i className="bi bi-mic-fill" aria-hidden="true" /> Share now</button>
          </div>
        ))}

        <div className="ief-layout" id="ief-list">
          {/* ── Main column ──────────────────────────────────────── */}
          <div className="ief-main">
            <div className="ief-toolbar">
              <div className="ief-tabs" role="tablist" aria-label="Experiences">
                <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
                  <i className="bi bi-grid-3x2-gap" aria-hidden="true" /> All experiences
                </button>
                <button role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>
                  <i className="bi bi-person" aria-hidden="true" /> My posts{mine?.experiences.length ? <span className="count">{mine.experiences.length}</span> : null}
                </button>
              </div>
              {tab === 'all' && (
                <div className="ief-filters">
                  <label className="ief-search">
                    <i className="bi bi-search" aria-hidden="true" />
                    <input placeholder="Search company, role or a question" aria-label="Search experiences" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
                    {q && <button className="x" aria-label="Clear search" onClick={() => { setQ(''); setPage(0); }}><i className="bi bi-x-lg" /></button>}
                  </label>
                  <select aria-label="Round" value={round} onChange={(e) => { setRound(e.target.value); setPage(0); }}>
                    <option value="">Any round</option>{ROUND_OPTIONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                  <select aria-label="Result" value={outcome} onChange={(e) => { setOutcome(e.target.value); setPage(0); }}>
                    <option value="">Any result</option><option value="offer">Selected</option><option value="rejected">Not selected</option><option value="waiting">Pending</option>
                  </select>
                </div>
              )}
            </div>

            {/* Phones: companies as a chip row (the side panel is hidden there). */}
            {tab === 'all' && companies.length > 0 && (
              <div className="ief-chips" role="group" aria-label="Companies">
                <button className={!company ? 'on' : ''} onClick={() => pickCompany('')}>All companies</button>
                {companies.map((c) => (
                  <button key={c.slug} className={company === c.slug ? 'on' : ''} onClick={() => pickCompany(c.slug)}>
                    {prettyCompany(c.name)} <span>{c.count}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'mine' ? (
              !mine ? <RowSkeletons n={2} />
                : !mine.experiences.length ? (
                  <div className="ief-empty">
                    <span className="ill"><i className="bi bi-mic" aria-hidden="true" /></span>
                    <h2>You have not shared an interview yet</h2>
                    <p>After your next interview, share it here. A voice note takes five minutes; we turn it into rounds and questions for you.</p>
                    <button className="ief-btn primary" onClick={() => share()}><i className="bi bi-mic-fill" aria-hidden="true" /> Share your interview</button>
                  </div>
                ) : (
                  <div className="ief-list">
                    {mine.experiences.map((e: ExpCard) => (
                      <ExperienceRow key={e.id} e={e} showStatus onOpen={() => nav(e.status === 'published' ? `${base}/${e.id}` : `${base}/share?id=${e.id}`)} />
                    ))}
                  </div>
                )
            ) : <>
              {data && (
                <div className="ief-resultline">
                  <span><b>{data.total}</b> experience{data.total === 1 ? '' : 's'}{company ? <> at <b>{prettyCompany(companyName)}</b></> : ''}{q ? <> matching “{q}”</> : ''}</span>
                  <span className="ief-resultline-actions">
                    {company && <button className="link" onClick={() => nav(`${base}/company/${company}`)}><i className="bi bi-lightning-charge" aria-hidden="true" /> Most-asked questions at {prettyCompany(companyName)}</button>}
                    {filtered && <button className="link muted" onClick={clearFilters}><i className="bi bi-x-circle" aria-hidden="true" /> Clear filters</button>}
                  </span>
                </div>
              )}

              {err && <div className="ihx-alert bad"><i className="bi bi-exclamation-triangle" aria-hidden="true" /> {err} <button className="link" onClick={load}>Try again</button></div>}
              {!data || (loading && !data.items.length) ? (!err && <RowSkeletons />)
                : !data.items.length ? (
                  <div className="ief-empty">
                    <span className="ill"><i className={`bi ${filtered ? 'bi-search' : 'bi-chat-square-quote'}`} aria-hidden="true" /></span>
                    <h2>{filtered ? 'Nothing matches those filters' : 'No experiences yet'}</h2>
                    <p>{filtered ? 'Try another company, round or result — or clear the filters.' : 'Be the first: share what you were asked in your last interview and help the next batch prepare.'}</p>
                    {filtered
                      ? <button className="ief-btn" onClick={clearFilters}>Clear filters</button>
                      : <button className="ief-btn primary" onClick={() => share()}><i className="bi bi-mic-fill" aria-hidden="true" /> Share your interview</button>}
                  </div>
                ) : <>
                  <div className={`ief-list ${loading ? 'dim' : ''}`}>{data.items.map((e) => <ExperienceRow key={e.id} e={e} onOpen={() => nav(`${base}/${e.id}`)} />)}</div>
                  {data.total > 24 && (
                    <div className="ief-pager">
                      <button className="ief-btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}><i className="bi bi-chevron-left" aria-hidden="true" /> Previous</button>
                      <span>Page {page + 1} of {Math.ceil(data.total / 24)}</span>
                      <button className="ief-btn sm" disabled={(page + 1) * 24 >= data.total} onClick={() => setPage(page + 1)}>Next <i className="bi bi-chevron-right" aria-hidden="true" /></button>
                    </div>
                  )}
                </>}
            </>}
          </div>

          {/* ── Side panel ───────────────────────────────────────── */}
          <aside className="ief-side">
            <section className="ief-panel">
              <h2><i className="bi bi-buildings" aria-hidden="true" /> Companies</h2>
              {!data ? <div className="ief-muted">Loading…</div>
                : !companies.length ? <div className="ief-muted">No companies yet.</div> : (
                  <ul className="ief-companies">
                    <li>
                      <button className={!company ? 'on' : ''} onClick={() => pickCompany('')}>
                        <span className="ief-all-ic"><i className="bi bi-grid" aria-hidden="true" /></span>
                        <span className="nm">All companies</span><span className="n">{stats.reports}</span>
                      </button>
                    </li>
                    {shownCompanies.map((c) => (
                      <li key={c.slug}>
                        <button className={company === c.slug ? 'on' : ''} onClick={() => pickCompany(c.slug)} aria-pressed={company === c.slug}>
                          <CompanyLogo name={prettyCompany(c.name)} size={30} />
                          <span className="nm">{prettyCompany(c.name)}{c.offers ? <small>{c.offers} offer{c.offers === 1 ? '' : 's'}</small> : null}</span>
                          <span className="n">{c.count}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              {companies.length > 8 && (
                <button className="link ief-more" onClick={() => setAllCompanies(!allCompanies)}>
                  {allCompanies ? 'Show fewer' : `Show all ${companies.length} companies`} <i className={`bi bi-chevron-${allCompanies ? 'up' : 'down'}`} aria-hidden="true" />
                </button>
              )}
            </section>

            <section className="ief-panel ief-howto">
              <h2><i className="bi bi-mic" aria-hidden="true" /> Interviewed recently?</h2>
              <ol>
                <li><b>Record or type</b><span>A 5-minute voice note is enough.</span></li>
                <li><b>We organise it</b><span>Into rounds and questions. You check it.</span></li>
                <li><b>The next batch prepares</b><span>Your name stays hidden if you like.</span></li>
              </ol>
              <button className="ief-btn primary block" onClick={() => share()}><i className="bi bi-mic-fill" aria-hidden="true" /> Share your interview</button>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default Feed;
