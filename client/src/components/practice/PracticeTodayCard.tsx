import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { practicePassApi, MyPractice } from '../../api/practicePassApi';
import { Bar, Box, Icon, Note, Tone } from '../studentUi';
import './practice.css';

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/**
 * "Today's practice": the tasks the institute asks for every working day, practice attendance against the
 * threshold, and placement standing with the exact way back if it is on hold. Renders nothing when the
 * institute has not switched the pass on. LMS students only; sits inside a student kit <Page>.
 */
const PracticeTodayCard: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const nav = useNavigate();
  const [p, setP] = useState<MyPractice | null>(null);
  useEffect(() => {
    let alive = true;
    practicePassApi.me().then((r) => { if (alive) setP(r); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  if (!p?.enabled || !p.tasks) return null;

  const s = p.standing;
  const done = p.tasks.filter((t) => t.done >= t.required).length;
  const pct = s?.pct ?? 100;
  const need = p.policy?.thresholdPct ?? 80;
  const status = p.policy?.exempt ? 'exempt' : s?.onHold ? 'hold' : pct < need ? 'risk' : 'ok';
  const tone: Tone = status === 'hold' ? 'bad' : status === 'risk' ? 'warn' : status === 'ok' ? 'ok' : '';

  return (
    <Box title="Today's practice" className="pt" side={<span>{p.todayExcused ? 'Day off' : `${done} of ${p.tasks.length} done`}</span>}>
      {p.todayExcused ? <p>No practice is required today.</p> : (
        <div className="pt-tasks">
          {p.tasks.map((t) => {
            const ok = t.done >= t.required;
            return (
              <button key={t.task} type="button" className={`pt-task ${ok ? 'ok' : ''}`} onClick={() => nav(t.link)}>
                <span className="pt-check">{ok && <Icon name="check" />}</span>
                <span className="pt-label">{t.label}</span>
                <span className="pt-go">{ok ? 'Done' : t.required > 1 ? `${t.done} of ${t.required}` : 'Start'}{!ok && <Icon name="arrow-right" />}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="pt-meter">
        <div><span>Practice attendance</span><b>{pct}%</b></div>
        <Bar pct={pct} mark={need} tone={tone} label={`Practice attendance ${pct}%, ${need}% needed`} />
        <small>{s?.metDays ?? 0} of {s?.countedDays ?? 0} working days. Placement support needs {need}%.</small>
      </div>
      {status === 'hold' && <Note tone="bad" icon="circle-pause"><b>Placement support is on hold.</b> {p.daysToRecover ? `Complete ${p.daysToRecover} more practice ${p.daysToRecover === 1 ? 'day' : 'days'} in a row to lift it.` : 'Keep practising daily to lift it.'}</Note>}
      {status === 'risk' && <Note tone="warn" icon="triangle-exclamation"><b>You are below {need}%.</b> {p.graceDaysLeft ? `The placement hold starts in ${days(p.graceDaysLeft)}.` : 'Practise today to stay eligible.'}</Note>}
      {status === 'ok' && <Note tone="ok" icon="circle-check"><b>Eligible for placement support.</b> {p.graceDaysLeft ? `The rule starts in ${days(p.graceDaysLeft)}.` : s?.streak ? `${days(s.streak)} in a row.` : ''}</Note>}
      {status === 'exempt' && <Note icon="circle-info">You are exempted from the daily practice rule.</Note>}
      {!compact && <button type="button" className="su-link" onClick={() => nav('/my-practice')}>Practice calendar <Icon name="arrow-right" /></button>}
    </Box>
  );
};

export default PracticeTodayCard;
