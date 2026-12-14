import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationApi } from '../../api';
import { Empty, Head, Icon, Loading, Note, Page, Tabs, clock, daysTo, whenWord } from '../../components/studentUi';
import './lmsStudent.css';

interface Item { _id: string; type: string; title: string; body: string; link?: string; read: boolean; createdAt: string }
const ICON: Record<string, [string, string]> = { placement_drive_new: ['briefcase', ''], placement_deadline: ['clock', 'warn'], placement_status: ['circle-check', 'ok'], general: ['bell', 'teal'] };
const group = (d: string) => { const n = daysTo(d); return n === 0 ? 'Today' : n === -1 ? 'Yesterday' : n > -7 ? 'This week' : 'Earlier'; };

/** The LMS student's notifications, newest first and grouped by day. Staff and CareerPilot keep their own page. */
const Notifications: React.FC = () => {
  const nav = useNavigate();
  const [list, setList] = useState<Item[] | null>(null);
  const [tab, setTab] = useState('all');
  const [err, setErr] = useState('');

  const load = useCallback(() => { notificationApi.list().then((r: any) => setList(r?.data || [])).catch(() => { setList([]); setErr('Could not load your notifications. Refresh the page to try again.'); }); }, []);
  useEffect(() => { load(); }, [load]);

  const open = (n: Item) => {
    if (!n.read) { setList((l) => (l || []).map((x) => (x._id === n._id ? { ...x, read: true } : x))); notificationApi.markRead(n._id).catch(() => load()); }
    if (n.link) nav(n.link);
  };
  const readAll = () => { setList((l) => (l || []).map((x) => ({ ...x, read: true }))); notificationApi.markAllRead().catch(() => load()); };

  const unread = (list || []).filter((n) => !n.read).length;
  const shown = (list || []).filter((n) => tab === 'all' || (tab === 'unread' ? !n.read : n.type.startsWith('placement')));
  const groups = Array.from(new Set(shown.map((n) => group(n.createdAt))));

  return (
    <Page>
      <Head title="Notifications" sub={list ? (unread ? `${unread} you have not read yet.` : 'You have read everything.') : ' '}>
        {unread > 0 && <button type="button" className="su-btn quiet small" onClick={readAll}><Icon name="check-double" /> Mark all as read</button>}
      </Head>
      {err && <Note tone="bad">{err}</Note>}
      <Tabs label="Show" value={tab} onChange={setTab} items={[{ key: 'all', label: 'All', count: list?.length }, { key: 'unread', label: 'Unread', count: unread }, { key: 'placement', label: 'Placements' }]} />
      {!list ? <Loading rows={4} height={84} /> : !shown.length ? <Empty icon="bell" title={tab === 'unread' ? 'Nothing unread' : 'No notifications'}><p>New assignments, drives and results show up here.</p></Empty> : groups.map((g) => (
        <section key={g} className="nt-group">
          <h2>{g}</h2>
          <ul className="su-box">
            {shown.filter((n) => group(n.createdAt) === g).map((n) => {
              const [icon, tone] = ICON[n.type] || ICON.general;
              return (
                <li key={n._id}><button type="button" className={`nt-row ${n.read ? '' : 'new'}`} onClick={() => open(n)}>
                  <span className={`su-ic ${tone}`}><Icon name={icon} /></span>
                  <span className="su-row-main"><span className="su-row-t">{n.title}</span><span className="nt-body">{n.body}</span></span>
                  <span className="nt-time">{g === 'Today' || g === 'Yesterday' ? '' : `${whenWord(n.createdAt)}, `}{clock(n.createdAt)}</span>
                  {!n.read && <span className="nt-dot" role="img" aria-label="Not read" />}
                  {n.link && <Icon name="chevron-right" />}
                </button></li>
              );
            })}
          </ul>
        </section>
      ))}
    </Page>
  );
};

export default Notifications;
