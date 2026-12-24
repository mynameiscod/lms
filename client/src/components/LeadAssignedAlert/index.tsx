import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocket } from '../../contexts/SocketContext';
import { useAuth } from '../../contexts/AuthContext';
import { AlertsMe, enablePush, fetchMe, flashTitle, permission, playChime, pushSupported, unlockSound } from './leadAlertDevice';
import './leadAlertDevice.css';
import './leadAssignedAlert.css';

/**
 * "A lead was assigned to you" — a live alert for staff (server: services/leadAlertService.ts,
 * realtime/userSocket.ts). The same alert is also in the bell, which polls, so a closed tab misses
 * nothing. Also refreshes the bell when any personal notification arrives.
 *
 * With Lead Alerts switched on by the admin, an alert stays until it is opened or closed, plays a
 * chime, blinks the tab title while the tab is in the background, and a person who gets lead alerts
 * is asked once to allow notifications on this device (push, works with the CRM closed).
 */
interface Alert { id: number; title: string; body: string; link: string; stage?: string; sticky: boolean }

export const NOTIFICATIONS_REFRESH = 'cb:notifications-refresh';
const LATER_KEY = 'cb:lead-alerts-push-later';
const LATER_DAYS = 7;

/** Card colour and icon by what the alert is about (stages: server models/LeadAlert.ts). */
const cardClass = (stage?: string) => (stage === 'manager' || stage === 'fu_manager' || stage === 'fu_overdue' ? ' warn'
  : stage === 'remind' || stage === 'fu_soon' || stage === 'fu_morning' ? ' remind' : '');
const cardIcon = (stage?: string) => ({
  manager: 'bi-exclamation-triangle-fill', fu_manager: 'bi-exclamation-triangle-fill', remind: 'bi-alarm-fill', reply: 'bi-whatsapp',
  fu_soon: 'bi-alarm-fill', fu_overdue: 'bi-clock-history', fu_morning: 'bi-calendar-check-fill',
} as Record<string, string>)[stage || ''] || 'bi-telephone-inbound-fill';

const laterActive = () => {
  try { const v = Number(localStorage.getItem(LATER_KEY) || 0); return v > Date.now(); } catch { return false; }
};
const setLater = () => { try { localStorage.setItem(LATER_KEY, String(Date.now() + LATER_DAYS * 86_400_000)); } catch { /* private window */ } };

export default function LeadAssignedAlert() {
  const { socket } = useSocket();
  const { user } = useAuth() as any;
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [me, setMe] = useState<AlertsMe | null>(null);
  const [ask, setAsk] = useState<'hidden' | 'ask' | 'busy' | 'denied' | 'error'>('hidden');
  const isStaff = !!user && user.role !== 'STUDENT';
  const meRef = useRef<AlertsMe | null>(null);
  meRef.current = me;

  // What the admin switched on, and whether this device should be asked to allow notifications.
  useEffect(() => {
    if (!isStaff) return;
    let live = true;
    fetchMe().then(async (m) => {
      if (!live) return;
      setMe(m);
      if (!m.enabled || !m.push || !m.counsellor || !pushSupported()) return;
      const p = permission();
      if (p === 'granted') { enablePush(m.publicKey, false); return; }   // keep this device registered
      if (p === 'default' && !laterActive()) setAsk('ask');
    }).catch(() => undefined);
    return () => { live = false; };
  }, [isStaff, user?._id, user?.id]);

  // Sound needs one click on the page first (browser rule).
  useEffect(() => {
    if (!isStaff) return;
    const once = () => unlockSound();
    window.addEventListener('pointerdown', once, { once: true });
    window.addEventListener('keydown', once, { once: true });
    return () => { window.removeEventListener('pointerdown', once); window.removeEventListener('keydown', once); };
  }, [isStaff]);

  // A push notification clicked while the CRM is open: go to the lead here.
  useEffect(() => {
    if (!isStaff || !pushSupported()) return;
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'lead-alert-open' && typeof e.data.link === 'string' && e.data.link.startsWith('/')) navigate(e.data.link); };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [isStaff, navigate]);

  useEffect(() => {
    if (!socket || !isStaff) return;
    const join = () => socket.emit('me:join');
    if (socket.connected) join();
    socket.on('connect', join);
    const onAssigned = (p: any) => {
      const id = Date.now() + Math.random();
      const sticky = !!p?.sticky;
      setAlerts(prev => [...prev.slice(-2), {
        id, sticky, stage: p?.stage,
        title: String(p?.title || 'New lead assigned').replace(/^[^\p{L}\p{N}]+/u, ''),
        body: String(p?.body || ''), link: String(p?.link || '/leads'),
      }]);
      if (p?.sound) playChime();
      window.dispatchEvent(new Event(NOTIFICATIONS_REFRESH));
      if (!sticky) setTimeout(() => setAlerts(prev => prev.filter(a => a.id !== id)), 12000);
    };
    const onNew = () => window.dispatchEvent(new Event(NOTIFICATIONS_REFRESH));
    socket.on('lead:assigned', onAssigned);
    socket.on('notifications:new', onNew);
    return () => {
      socket.off('connect', join);
      socket.off('lead:assigned', onAssigned);
      socket.off('notifications:new', onNew);
    };
  }, [socket, isStaff]);

  // Blink the tab title while alerts wait and the tab is in the background.
  useEffect(() => {
    const sticky = alerts.filter(a => a.sticky).length;
    flashTitle(sticky);
    const onVis = () => flashTitle(document.hidden ? alerts.filter(a => a.sticky).length : 0);
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); flashTitle(0); };
  }, [alerts]);

  const turnOn = useCallback(async () => {
    const m = meRef.current;
    if (!m) return;
    setAsk('busy');
    const r = await enablePush(m.publicKey, true);
    if (r === 'on') setAsk('hidden');
    else if (r === 'denied') setAsk('denied');
    else setAsk('error');
  }, []);

  const close = (id: number) => setAlerts(prev => prev.filter(a => a.id !== id));
  return (
    <>
      {alerts.length > 0 && (
        <div className="laa" role="region" aria-label="New lead alerts">
          {alerts.map(a => (
            <div key={a.id} className={`laa-card${cardClass(a.stage)}`} role="alert">
              <span className="laa-ic"><i className={`bi ${cardIcon(a.stage)}`} /></span>
              <div className="laa-body">
                <b>{a.title}</b>
                {a.body && <span>{a.body}</span>}
                <button type="button" className="laa-go" onClick={() => { close(a.id); navigate(a.link); }}>
                  {a.link.includes('reassign=1') ? 'Open to reassign' : a.link.startsWith('/leads/') ? 'Open lead' : a.link === '/my-team' ? 'Open my team' : 'Open my queue'} <i className="bi bi-arrow-right" />
                </button>
              </div>
              <button type="button" className="laa-x" aria-label="Dismiss" onClick={() => close(a.id)}><i className="bi bi-x-lg" /></button>
            </div>
          ))}
        </div>
      )}
      {ask !== 'hidden' && (
        <div className="lad-ask" role="dialog" aria-label="Lead alerts on this device">
          <span className="lad-ic"><i className="bi bi-bell-fill" /></span>
          <div className="lad-body">
            {ask === 'denied' ? (
              <>
                <b>Notifications are blocked on this browser</b>
                <span>To get new-lead alerts with the CRM closed, allow notifications for this site in the browser's site settings (the lock icon next to the address).</span>
              </>
            ) : ask === 'error' ? (
              <>
                <b>Could not turn on alerts here</b>
                <span>This browser did not accept it. Try Chrome or Edge, or on iPhone add the CRM to your Home Screen first.</span>
              </>
            ) : (
              <>
                <b>Get new-lead alerts on this device</b>
                <span>A notification pops up when a lead is assigned to you, even with the CRM closed.</span>
              </>
            )}
            <div className="lad-actions">
              {(ask === 'ask' || ask === 'busy') && <button type="button" className="lad-on" onClick={turnOn} disabled={ask === 'busy'}>{ask === 'busy' ? 'Turning on…' : 'Turn on'}</button>}
              <button type="button" className="lad-later" onClick={() => { setLater(); setAsk('hidden'); }}>{ask === 'ask' ? 'Not now' : 'Close'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
