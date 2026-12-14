import React, { useEffect, useState } from 'react';
import { practicePassApi, MyPractice as MyPracticeData, TaskCounts } from '../../api/practicePassApi';
import PracticeTodayCard from '../../components/practice/PracticeTodayCard';
import { Box, Empty, Head, Loading, Page } from '../../components/studentUi';
import '../../components/practice/practice.css';

const TASK_SHORT: Record<string, string> = { communication: 'Comm', coding_problem: 'Code', assignment: 'Assign', thinking_lab: 'Think', project_task: 'Project' };
const EXCUSE: Record<string, string> = { weekly_off: 'Weekly off', holiday: 'Holiday', leave: 'Leave', before_start: 'Not started', exempt: 'Exempt' };

export const PracticeCalendar: React.FC<{ days: { date: string; met: boolean; excused?: string | null; done: TaskCounts; required: TaskCounts }[]; today?: string }> = ({ days, today }) => {
  if (!days.length) return <div style={{ color: '#64748b' }}>No days yet.</div>;
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const first = new Date(`${sorted[0].date}T00:00:00Z`).getUTCDay();
  return (
    <div className="pp-cal">
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="pp-cal-h">{d}</div>)}
      {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} className="pp-day empty" />)}
      {sorted.map((d) => {
        const isToday = d.date === today;
        const cls = d.excused ? 'off' : d.met ? 'met' : isToday ? '' : 'miss';
        const need = Object.entries(d.required || {}).filter(([, v]) => (v as number) > 0);
        return (
          <div key={d.date} className={`pp-day ${cls} ${isToday ? 'today' : ''}`} title={d.date}>
            <b>{Number(d.date.slice(8))}</b>
            {d.excused ? <small>{EXCUSE[d.excused] || d.excused}</small> : need.map(([k, v]) => (
              <small key={k}>{((d.done as any)?.[k] || 0) >= (v as number) ? '✓' : '✗'}<span className="pp-day-t"> {TASK_SHORT[k]}</span></small>
            ))}
          </div>
        );
      })}
    </div>
  );
};

/** A student's own practice page: today's card plus the calendar of the rolling window. */
const MyPractice: React.FC = () => {
  const [p, setP] = useState<MyPracticeData | null>(null);
  useEffect(() => { practicePassApi.me().then(setP).catch(() => setP({ enabled: false })); }, []);
  return (
    <Page>
      <Head title="My practice" sub="Complete the tasks your institute sets on every working day. Your practice attendance decides placement support." />
      {!p ? <Loading rows={2} height={220} /> : !p.enabled ? (
        <Empty icon="calendar-check" title="Daily practice is not switched on"><p>Your institute has not started daily practice tracking yet.</p></Empty>
      ) : <div className="su-split pp-split">
        <PracticeTodayCard compact />
        <Box title={`Last ${p.policy?.windowDays ?? 30} days`}>
          <PracticeCalendar days={p.calendar || []} today={p.today} />
          <div className="pt-key"><span><i className="met" /> Practice day</span><span><i className="miss" /> Missed</span><span><i /> Day off, holiday or leave</span></div>
        </Box>
      </div>}
    </Page>
  );
};

export default MyPractice;
