import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hmsClassApi, HmsClass } from '../../api';
import { Box, Empty, Head, Icon, Loading, Note, Page, clock, day, whenWord } from '../../components/studentUi';
import './lmsStudent.css';

const at = (c: HmsClass) => +new Date(c.scheduledAt);
const over = (c: HmsClass) => c.status === 'ended' || c.status === 'cancelled' || (c.status === 'scheduled' && at(c) + c.durationMin * 60000 < Date.now());
const length = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const PLACE: Record<string, string> = { online: 'Online', offline: 'In the classroom', hybrid: 'Online or in the classroom' };

/** A student's classes: the one on now, what is coming grouped by day, then the past ones. Staff keep the hosting page. */
const LiveClasses: React.FC = () => {
  const nav = useNavigate();
  const [list, setList] = useState<HmsClass[] | null>(null);
  const [bad, setBad] = useState(false);
  const [all, setAll] = useState(false);

  const load = useCallback(() => { hmsClassApi.list().then((r: any) => { setList(r?.data || []); setBad(false); }).catch(() => { setBad(true); setList((l) => l || []); }); }, []);
  // A class goes live while the page is open: look again every minute.
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);

  const live = (list || []).filter((c) => c.status === 'live');
  const coming = (list || []).filter((c) => c.status === 'scheduled' && !over(c)).sort((a, b) => at(a) - at(b));
  const past = (list || []).filter(over).sort((a, b) => at(b) - at(a));
  const days = Array.from(new Set(coming.map((c) => new Date(c.scheduledAt).toDateString())));

  return (
    <Page>
      <Head title="Live classes" sub="Join your class when it starts. The button appears here by itself." />
      {bad && <Note tone="bad">Could not load your classes. The page tries again every minute.</Note>}
      {!list ? <Loading rows={3} height={130} /> : <>
        {live.map((c) => (
          <section key={c._id} className="lc-live">
            <div><span><i /> Live now</span><h2>{c.title}</h2><p>{c.instructorName}, started {clock(c.scheduledAt)}</p></div>
            <button type="button" className="su-btn" onClick={() => nav(`/hms-classes/${c._id}/room`)}><Icon name="video" /> Join class</button>
          </section>
        ))}

        <div className={past.length ? 'su-split' : 'su-col'}>
        {!coming.length ? <Empty icon="calendar" title={live.length ? 'Nothing after this class yet' : 'No class scheduled'}><p>Your next class shows here as soon as your trainer adds it.</p></Empty> : (
          <Box title="Coming up">
            {days.map((d) => (
              <div key={d} className="lc-day">
                <h3>{whenWord(d)}</h3>
                <ul className="su-rows">
                  {coming.filter((c) => new Date(c.scheduledAt).toDateString() === d).map((c) => (
                    <li key={c._id} className="su-row lc-row">
                      <span className="lc-time"><b>{clock(c.scheduledAt)}</b><small>{length(c.durationMin)}</small></span>
                      <span className="su-row-main"><span className="su-row-t">{c.title}</span><span className="su-row-s">{c.instructorName}. {PLACE[c.mode] || ''}</span>{c.description && <span className="su-row-s">{c.description}</span>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Box>
        )}

        {past.length > 0 && (
          <Box title="Past classes" side={<span>{past.length}</span>}>
            <ul className="su-rows">
              {(all ? past : past.slice(0, 8)).map((c) => (
                <li key={c._id} className="su-row">
                  <span className="su-row-main"><span className="su-row-t">{c.title}</span><span className="su-row-s">{day(c.scheduledAt, { weekday: 'short', day: 'numeric', month: 'short' })}, {clock(c.scheduledAt)}. {c.instructorName}</span></span>
                  {c.status === 'cancelled' ? <span className="su-tag bad">Cancelled</span> : c.status === 'scheduled' ? <span className="su-tag">Not held</span> : c.recordingReady ? <span className="su-tag info">Recorded</span> : <span className="su-tag">Finished</span>}
                </li>
              ))}
            </ul>
            {!all && past.length > 8 && <button type="button" className="su-link" onClick={() => setAll(true)}>Show all {past.length} classes</button>}
          </Box>
        )}
        </div>
      </>}
    </Page>
  );
};

export default LiveClasses;
