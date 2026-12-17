import React from 'react';
import './WeeklyReports.css';

/**
 * One student's custom-range report (the body of Weekly Reports → Custom report), shared with the
 * student profile's Full Report tab so both show the same thing.
 */
export type GlanceState = 'done' | 'partial' | 'missed' | 'pending' | 'none';
export const fmtDay = (ymd: string) => {
  const t = Date.parse(`${ymd}T00:00:00`);
  return isNaN(t) ? ymd : new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
export const MARK: Record<GlanceState, string> = { done: '✓', partial: '◐', missed: '✗', pending: '•', none: '–' };
export const WORD: Record<GlanceState, string> = { done: 'Done', partial: 'Partly done', missed: 'Missed', pending: 'Not due yet', none: 'Nothing set' };
export const scoreColor = (s: number) => (s >= 70 ? '#047857' : s >= 50 ? '#B86B00' : '#B91C1C');
export const frac = (a: number, b: number) => (b ? `${a}/${b}` : '–');
const Status: React.FC<{ s: string }> = ({ s }) => (
  <span className={`wr-pill ${s === 'done' ? 'done' : s === 'missed' ? 'missed' : 'pending'}`}><span>{s === 'done' ? 'Done' : s === 'missed' ? 'Missed' : 'Open'}</span></span>
);

const PeriodReportView: React.FC<{
  r: any;
  downloading: '' | 'pdf' | 'xlsx';
  onDownload: (format: 'pdf' | 'xlsx') => void;
  /** Hides the name/eyebrow (the profile already shows who it is). */
  compactHead?: boolean;
}> = ({ r, downloading, onDownload, compactHead }) => (
    <div className="cr-report">
      <div className="cr-head">
        <div>
          {!compactHead && <div className="cr-eyebrow">Student report · {r.copy === 'staff' ? 'staff copy' : 'student copy'}</div>}
          {compactHead ? <h2>Full report</h2> : <h2>{r.student.name}</h2>}
          <div className="cr-sub">{r.period.label}{r.student.batchName ? ` · ${r.student.batchName}` : ''} · {r.days} days</div>
        </div>
        <div className="cr-head-right">
          {r.overall.hasData
            ? <div className="cr-score"><b style={{ color: scoreColor(r.overall.score) }}>{r.overall.score}</b><span>/100 · Grade {r.overall.grade}</span></div>
            : <div className="cr-score muted">No score for this period</div>}
          <div className="cr-dl">
            <button className="wr-btn outline sm" disabled={!!downloading} onClick={() => onDownload('pdf')}>{downloading === 'pdf' ? 'Preparing…' : '⬇ PDF'}</button>
            <button className="wr-btn outline sm" disabled={!!downloading} onClick={() => onDownload('xlsx')}>{downloading === 'xlsx' ? 'Preparing…' : '⬇ Excel'}</button>
          </div>
        </div>
      </div>

      <div className="cr-glance">
        {r.glance.map((g: any) => (
          <div key={g.key} className={`cr-tile ${g.state}`}><div className="cr-tile-label">{MARK[g.state as GlanceState]} {g.label}</div><div className="cr-tile-detail">{g.detail}</div></div>
        ))}
        <div className={`cr-tile ${r.drives.length ? 'done' : 'none'}`}><div className="cr-tile-label">{r.drives.length ? '✓' : '–'} Placement drives</div><div className="cr-tile-detail">{r.drives.length ? `${r.drives.length} attended` : 'None'}</div></div>
      </div>

      <section className="cr-sec">
        <h3>Week by week</h3>
        <div className="cr-scroll">
          <table className="cr-table cr-weeks">
            <thead><tr><th>Week</th><th className="r">Score</th><th>Classes</th><th>Quizzes</th><th>Assign.</th><th>Interview</th><th>Speaking</th><th>Thinking</th><th>Drives</th></tr></thead>
            <tbody>
              {r.weeks.map((w: any) => (
                <tr key={w.start}>
                  <td className="nowrap">{w.label}</td>
                  <td className="r"><b style={{ color: w.hasData ? scoreColor(w.score) : '#94A3B8' }}>{w.hasData ? w.score : '–'}</b></td>
                  <td>{frac(w.classes.present, w.classes.total)}</td>
                  <td className={w.quizzes.missed ? 'bad' : ''}>{frac(w.quizzes.done, w.quizzes.set)}</td>
                  <td className={w.assignments.missed ? 'bad' : ''}>{frac(w.assignments.done, w.assignments.set)}</td>
                  <td>{w.interviews.taken || w.interviews.absent ? `${w.interviews.taken}${w.interviews.absent ? ` · ${w.interviews.absent} absent` : ''}` : '–'}</td>
                  <td className={w.communication.expected && w.communication.done < w.communication.expected ? 'bad' : ''}>{w.communication.expected ? frac(w.communication.done, w.communication.expected) : w.communication.active ? `${w.communication.active}d` : '–'}</td>
                  <td className={w.thinking.expected && w.thinking.done < w.thinking.expected ? 'bad' : ''}>{w.thinking.expected ? frac(w.thinking.done, w.thinking.expected) : w.thinking.active ? `${w.thinking.active}d` : '–'}</td>
                  <td>{w.drives || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="cr-two">
        <section className="cr-sec">
          <h3>Quizzes <small>{r.quizzes.assigned ? `${r.quizzes.attempted}/${r.quizzes.assigned} done · ${r.quizzes.missed} missed${r.quizzes.attempted ? ` · avg ${r.quizzes.avgScore}%` : ''}` : ''}</small></h3>
          {r.quizzes.items.length ? (
            <table className="cr-table"><tbody>
              {r.quizzes.items.map((i: any, k: number) => (
                <tr key={k}><td><div className="cr-item">{i.title}</div><div className="cr-muted">{fmtDay(i.date)}</div></td><td><Status s={i.status} /></td><td className="r">{i.score !== null ? `${i.score}%` : '–'}</td></tr>
              ))}
            </tbody></table>
          ) : <div className="cr-empty">No quizzes in this period.</div>}
        </section>
        <section className="cr-sec">
          <h3>Assignments <small>{r.assignments.assigned ? `${r.assignments.submitted}/${r.assignments.assigned} submitted · ${r.assignments.missed} missed` : ''}</small></h3>
          {r.assignments.items.length ? (
            <table className="cr-table"><tbody>
              {r.assignments.items.map((i: any, k: number) => (
                <tr key={k}><td><div className="cr-item">{i.title}</div><div className="cr-muted">{fmtDay(i.date)}</div></td><td><Status s={i.status} /></td><td className="r">{i.score !== null ? `${i.score}%` : '–'}</td></tr>
              ))}
            </tbody></table>
          ) : <div className="cr-empty">No assignments in this period.</div>}
        </section>
      </div>

      <div className="cr-two">
        <section className="cr-sec">
          <h3>Class attendance</h3>
          {r.attendance.totalClasses ? (
            <div className="cr-stats">
              <div><b>{r.attendance.percentage}%</b><span>Attendance</span></div>
              <div><b>{r.attendance.present}</b><span>Present</span></div>
              <div><b className={r.attendance.absent ? 'bad' : ''}>{r.attendance.absent}</b><span>Absent</span></div>
              <div><b>{r.attendance.late}</b><span>Late</span></div>
              <div><b>{r.attendance.leave}</b><span>Leave</span></div>
            </div>
          ) : <div className="cr-empty">No classes marked in this period.</div>}
        </section>
        <section className="cr-sec">
          <h3>Mock interviews <small>{r.interview.taken ? `${r.interview.taken} taken · avg ${r.interview.avgScore}%` : ''}{r.interview.absent ? ` · ${r.interview.absent} absent` : ''}</small></h3>
          {r.interview.items.length ? (
            <table className="cr-table"><tbody>
              {r.interview.items.map((x: any, k: number) => (
                <tr key={k}>
                  <td><div className="cr-item">{x.title}</div><div className="cr-muted">{fmtDay(x.date)}</div>{x.remarks && <div className="cr-remark">“{x.remarks}”</div>}</td>
                  <td className="r">{x.absent ? <span className="wr-pill missed"><span>Absent</span></span> : x.score !== null ? `${x.score}%` : '–'}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <div className="cr-empty">No mock interviews in this period.</div>}
        </section>
      </div>

      <div className="cr-two">
        {(['communication', 'thinking'] as const).map((k) => {
          const w = r[k];
          const title = k === 'communication' ? 'AI Communication Lab' : 'Thinking Lab';
          return (
            <section className="cr-sec" key={k}>
              <h3>{title}</h3>
              <div className="cr-muted cr-src">{w.expectedDays
                ? (w.source === 'scheduled' ? 'Expected = days the batch had a challenge set.' : 'Expected = Daily Practice Pass working days.')
                : w.activeDays ? 'Nothing was set; these are days practised on their own.' : 'Nothing set and nothing done in this period.'}</div>
              {(w.expectedDays > 0 || w.activeDays > 0) && (
                <div className="cr-stats">
                  <div><b className={w.missedDays ? 'bad' : ''}>{w.expectedDays ? `${w.doneDays}/${w.expectedDays}` : w.activeDays}</b><span>{w.expectedDays ? 'Days done' : 'Days practised'}</span></div>
                  {k === 'communication'
                    ? <><div><b>{w.recordings}</b><span>Recordings</span></div><div><b>{w.avgScore ?? '–'}</b><span>AI score</span></div></>
                    : <><div><b>{w.solved}/{w.attempted}</b><span>Solved</span></div><div><b>{w.avgScore ?? '–'}</b><span>Avg score</span></div></>}
                </div>
              )}
              {k === 'communication' && w.skillsChange?.length > 0 && (
                <table className="cr-table cr-skills">
                  <thead><tr><th>Skill</th><th className="r">Start</th><th className="r">End</th><th className="r">Change</th></tr></thead>
                  <tbody>{w.skillsChange.map((s: any) => (
                    <tr key={s.label}><td>{s.label}</td><td className="r">{s.from}</td><td className="r">{s.to}</td>
                      <td className={`r ${s.to > s.from ? 'good' : s.to < s.from ? 'bad' : ''}`}>{s.to - s.from >= 0 ? '+' : ''}{s.to - s.from}</td></tr>
                  ))}</tbody>
                </table>
              )}
              {k === 'thinking' && w.attempted > 0 && <div className="cr-muted">Easy {w.difficulty.easy} · Medium {w.difficulty.medium} · Hard {w.difficulty.hard} · hints {w.hintsUsed}</div>}
              {(w.strength || w.improve || w.weakness || w.focus) && (
                <ul className="cr-notes">
                  {w.strength && <li><b>💪 Strength:</b> {w.strength}</li>}
                  {(w.improve || w.weakness) && <li><b>🎯 Work on:</b> {w.improve || w.weakness}</li>}
                  {w.focus && <li><b>➡️ Latest focus:</b> {w.focus}</li>}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <section className="cr-sec">
        <h3>Placement drives <small>{r.copy === 'staff' ? 'every drive they were put forward for' : 'drives attended'}</small></h3>
        {r.driveLog.length ? (
          <div className="cr-scroll">
            <table className="cr-table cr-drives">
              <thead><tr><th>Day</th><th>Company</th><th>Role</th>{r.copy === 'staff' ? <><th>Result</th><th className="r">Offer</th><th>Company feedback</th></> : <th>Held</th>}</tr></thead>
              <tbody>{r.driveLog.map((d: any, k: number) => (
                <tr key={k}>
                  <td className="nowrap">{fmtDay(d.day)}</td><td>{d.company}</td><td>{d.role}</td>
                  {r.copy === 'staff'
                    ? <><td className={/Offer|Joined/.test(d.status) ? 'good' : /Not selected|Did not/.test(d.status) ? 'bad' : ''}>{d.status}{d.roundReached ? ` (${d.roundReached})` : ''}</td><td className="r">{d.offerCtc ? `${d.offerCtc} LPA` : '–'}</td><td className="cr-muted">{d.companyFeedback || '—'}</td></>
                    : <td>{d.mode || '—'}</td>}
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <div className="cr-empty">No drives in this period.</div>}
      </section>

      {r.practice && (
        <section className="cr-sec">
          <h3>Daily Practice Pass</h3>
          <div className="cr-stats">
            <div><b>{r.practice.metDays}/{r.practice.countedDays}</b><span>Days met</span></div>
            <div><b>{r.practice.pct}%</b><span>Practice attendance</span></div>
            <div><b>{r.practice.streak}</b><span>Streak</span></div>
          </div>
          {r.practice.onHold && <div className="cr-remark bad">Placement support is on hold.</div>}
        </section>
      )}
    </div>
);

export default PeriodReportView;
