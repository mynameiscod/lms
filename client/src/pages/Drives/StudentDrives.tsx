import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { placementDriveApi } from '../../api';
import { CompanyLogo } from '../InterviewHub/parts';
import { Empty, Head, Icon, Loading, Note, Page, Tabs, Tone, daysTo, longDay } from '../../components/studentUi';
import '../InterviewHub/hub.css';
import '../LmsStudent/lmsStudent.css';

/**
 * Drives, the student side: open placement drives to apply to, and every application with its result.
 * Each drive links to what earlier candidates were asked at that company, so a student prepares from real
 * interviews rather than guesses.
 */
interface Drive {
  _id: string; companyName: string; role: string; ctcMin?: number; ctcMax?: number; location?: string; driveType?: string; status: string; applyDeadline?: string; driveDate?: string;
  eligibility?: { minCgpa?: number; allowedBranches?: string[]; allowedYears?: number[]; maxBacklogs?: number };
  applicants?: string[]; applicantCount?: number; rounds?: { name: string; date?: string; venue?: string }[];
}
interface Application { _id: string; companyName: string; role: string; ctcMin?: number; ctcMax?: number; driveDate?: string; status: string; driveStatus: string }

const slug = (s: string) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const ctc = (d: { ctcMin?: number; ctcMax?: number }) => (d.ctcMin && d.ctcMin === d.ctcMax ? `₹${d.ctcMin} LPA` : d.ctcMin && d.ctcMax ? `₹${d.ctcMin} to ${d.ctcMax} LPA` : d.ctcMin ? `₹${d.ctcMin} LPA or more` : d.ctcMax ? `Up to ₹${d.ctcMax} LPA` : 'Not disclosed');
const STATUS: Record<string, [Tone, string]> = { applied: ['info', 'Applied'], shortlisted: ['warn', 'Shortlisted'], interviewing: ['warn', 'Interviewing'], selected: ['ok', 'Selected'], placed: ['ok', 'Placed'], rejected: ['bad', 'Not selected'], withdrawn: ['', 'Withdrawn'] };
const eligible = (e: Drive['eligibility'] = {}) => [
  e.minCgpa != null && `CGPA ${e.minCgpa} or above`, e.maxBacklogs != null && (e.maxBacklogs ? `up to ${e.maxBacklogs} backlogs` : 'no backlogs'),
  e.allowedBranches?.length && e.allowedBranches.join(', '), e.allowedYears?.length && `passing out ${e.allowedYears.join(', ')}`,
].filter(Boolean).join('; ');

const StudentDrives: React.FC = () => {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') === 'applications' ? 'applications' : 'open';
  const [drives, setDrives] = useState<Drive[] | null>(null);
  const [apps, setApps] = useState<Application[] | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null);
  const me = localStorage.getItem('userId') || '';

  const load = useCallback(async () => {
    const [d, a] = await Promise.allSettled([placementDriveApi.list('active'), placementDriveApi.getMyApplications()]) as any[];
    // Drives still open first; closed ones stay below for reference.
    const shut = (x: Drive) => (x.applyDeadline && daysTo(x.applyDeadline) < 0 ? 1 : 0);
    setDrives(Array.isArray(d.value?.data) ? [...d.value.data].sort((x: Drive, y: Drive) => shut(x) - shut(y)) : []); setApps(Array.isArray(a.value?.data) ? a.value.data : []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const applied = (d: Drive) => (d.applicants || []).map(String).includes(me) || !!apps?.some((a) => a._id === d._id && a.status !== 'withdrawn');
  const toggle = async (d: Drive) => {
    const was = applied(d);
    if (was && !window.confirm(`Withdraw your application to ${d.companyName}?`)) return;
    setBusy(d._id); setMsg(null);
    try {
      if (was) await placementDriveApi.withdraw(d._id); else await placementDriveApi.apply(d._id);
      setMsg({ tone: 'ok', text: was ? `You withdrew from ${d.companyName}.` : `You applied to ${d.companyName}. Open its prep pack to get ready.` });
      await load();
    } catch (e: any) { setMsg({ tone: 'bad', text: e?.message || 'Could not update your application. Try again.' }); }
    setBusy('');
  };

  return (
    <Page>
      <Head title="Drives" sub="Placement drives you can apply to, and the result of every application.">
        <button type="button" className="su-btn quiet small" onClick={() => nav('/interview-experiences')}><Icon name="comments" /> Interview experiences</button>
      </Head>
      <Tabs label="Show" value={tab} onChange={(t) => setSp(t === 'open' ? {} : { tab: t })} items={[{ key: 'open', label: 'Open drives', count: drives?.length }, { key: 'applications', label: 'My applications', count: apps?.length }]} />
      {msg && <Note tone={msg.tone}>{msg.text}</Note>}

      {!drives || !apps ? <Loading rows={2} height={220} /> : tab === 'open' ? (!drives.length ? (
        <Empty icon="building" title="No open drives right now"><p>New drives appear here the moment they are posted. Until then, read what companies asked earlier candidates.</p><button type="button" className="su-btn" onClick={() => nav('/interview-experiences')}>Read interview experiences</button></Empty>
      ) : (
        <div className="su-grid dr-grid">
          {drives.map((d) => {
            const on = applied(d);
            // Open until the end of the last day.
            const left = d.applyDeadline ? daysTo(d.applyDeadline) : null;
            const closed = left !== null && left < 0;
            const who = eligible(d.eligibility);
            const count = d.applicantCount ?? d.applicants?.length ?? 0;
            return (
              <article key={d._id} className="su-box su-card">
                <div className="su-card-top"><CompanyLogo name={d.companyName} size={50} /><div><h3>{d.companyName}</h3><span className="su-soft">{d.role}</span></div>{on ? <span className="su-tag ok"><Icon name="check" /> Applied</span> : closed ? <span className="su-tag">Closed</span> : null}</div>
                <dl className="dr-facts">
                  <div><dt>Salary</dt><dd>{ctc(d)}</dd></div>
                  {d.location && <div><dt>Location</dt><dd>{d.location}</dd></div>}
                  {d.driveDate && <div><dt>Drive on</dt><dd>{longDay(d.driveDate)}</dd></div>}
                  {d.applyDeadline && <div><dt>{closed ? 'Closed on' : 'Apply by'}</dt><dd>{longDay(d.applyDeadline)}{!closed && !on && left! <= 3 && <span className={`su-due ${left! <= 1 ? 'bad' : 'warn'}`}> {left === 0 ? 'Last day' : `${left} ${left === 1 ? 'day' : 'days'} left`}</span>}</dd></div>}
                </dl>
                {who && <p className="su-small"><b>Who can apply:</b> {who}</p>}
                {!!d.rounds?.length && <ol className="dr-rounds" aria-label="Rounds">{d.rounds.map((r, i) => <li key={i}><i>{i + 1}</i>{r.name}</li>)}</ol>}
                <div className="su-card-foot">
                  {on ? <button type="button" className="su-btn small" onClick={() => nav(`/drives/${d._id}/prep`)}>Open prep pack</button>
                    : <button type="button" className="su-btn small" disabled={closed || busy === d._id} onClick={() => toggle(d)}>{busy === d._id ? 'Applying' : closed ? 'Applications closed' : 'Apply'}</button>}
                  <button type="button" className="su-btn small quiet" onClick={() => nav(`/interview-experiences/company/${slug(d.companyName)}`)}>Past questions</button>
                  <span className="grow" />
                  {on ? <button type="button" className="su-link" disabled={busy === d._id} onClick={() => toggle(d)}>Withdraw</button> : count > 0 && <span className="su-soft su-small">{count} applied</span>}
                </div>
              </article>
            );
          })}
        </div>
      )) : !apps.length ? <Empty icon="paper-plane" title="No applications yet"><p>Apply to an open drive and follow the result here.</p><button type="button" className="su-btn" onClick={() => setSp({})}>See open drives</button></Empty> : (
        <div className="su-box">
          <ul className="su-rows">
            {apps.map((a) => {
              const [tone, label] = STATUS[a.status] || ['', a.status];
              const over = a.driveStatus === 'completed' || (a.driveDate && new Date(a.driveDate) < new Date());
              return (
                <li key={a._id} className="su-row dr-app">
                  <CompanyLogo name={a.companyName} size={50} />
                  <span className="su-row-main"><span className="su-row-t">{a.companyName}</span><span className="su-row-s">{a.role}. {ctc(a)}{a.driveDate ? `. Drive on ${longDay(a.driveDate)}` : ''}</span></span>
                  <span className={`su-tag ${tone}`}>{label}</span>
                  <span className="dr-acts"><button type="button" className="su-btn small quiet" onClick={() => nav(`/drives/${a._id}/prep`)}>Prep pack</button>
                    {over && <button type="button" className="su-btn small" onClick={() => nav(`/interview-experiences/share?company=${encodeURIComponent(a.companyName)}`)}>Share how it went</button>}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Page>
  );
};

export default StudentDrives;
