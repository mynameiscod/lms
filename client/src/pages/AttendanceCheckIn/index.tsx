import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Icon, Tone } from '../../components/studentUi';
import './checkIn.css';
import { studentRulesApi, CheckInResult, deviceId } from '../../api/studentRulesApi';

/**
 * Where a student lands after scanning the classroom QR code with their phone camera. Marks them
 * present (or checked out) straight away. Asks for the phone's location only if the institute
 * requires it.
 *
 * The code on the screen changes every few seconds, so the first thing this page does — before
 * login, before anything else loads — is swap it for a 15-minute ticket (public /scan). That way a
 * slow phone, or a student who has to log in first (on iPhone the camera opens Safari, which is
 * often not where they are logged in), still checks in with the code they scanned. "Try again"
 * reuses the ticket, so after switching to the office Wi-Fi there is no need to scan again.
 */

type State =
  | { kind: 'working'; text: string }
  | { kind: 'done'; result: CheckInResult }
  | { kind: 'error'; text: string; code?: string };

const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const getLocation = () => new Promise<{ lat: number; lng: number }>((ok, bad) => {
  if (!navigator.geolocation) { bad(new Error('This phone’s browser cannot share its location.')); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
    (e) => bad(new Error(e.code === 1
      ? (isIos()
        ? 'Location access was refused. On iPhone: Settings → Privacy & Security → Location Services → Safari Websites → "While Using", then tap Try again.'
        : 'Location access was refused. Allow location for this site in your browser settings, then tap Try again.')
      : 'Could not read your location. Turn on location and tap Try again.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  );
});

const errOf = (e: any): { text: string; code?: string } => {
  const code = e?.response?.data?.code;
  if (!e?.response) return { text: e?.message && !/network/i.test(e.message) ? e.message : 'No internet connection. Check that your phone is connected to the office Wi-Fi, then tap Try again.', code: e?.message ? undefined : 'OFFLINE' };
  return { text: e.response.data?.message || 'Could not check you in. Tap Try again.', code };
};

/** How to scan, shown beside any answer that needs a fresh scan. */
const HOW: [string, string, string][] = [
  ['mobile-screen-button', 'Open your phone camera', 'The normal camera app. You do not need another app.'],
  ['qrcode', 'Point it at the classroom screen', 'The code changes every few seconds, so scan the one showing now.'],
  ['circle-check', 'Tap the link that appears', 'You are marked present straight away.'],
];

/** The answer on one side, what to do or the details on the other. On a phone the answer comes first. */
const Check: React.FC<{ icon?: string; tone?: Tone; busy?: boolean; title: string; sub?: React.ReactNode; act?: React.ReactNode; children?: React.ReactNode }> = ({ icon = 'circle-info', tone = '', busy, title, sub, act, children }) => (
  <main className="su ck">
    <header><img src="/assets/logo.png" alt="CodeBegun" /><span>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span></header>
    <div className={`ck-card ${children ? '' : 'one'}`}>
      <section className={`ck-say ${busy ? 'busy' : tone}`} aria-live="polite">
        <span className="ck-ic">{busy ? <i className="ck-spin" aria-hidden /> : <Icon name={icon} />}</span>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
        {act && <div className="ck-act">{act}</div>}
      </section>
      {children && <section className="ck-more">{children}</section>}
    </div>
  </main>
);

const HowTo: React.FC = () => (
  <><h2>How to check in</h2><ol className="ck-how">{HOW.map(([icon, t, d]) => <li key={t}><span className="su-ic teal"><Icon name={icon} /></span><span><b>{t}</b>{d}</span></li>)}</ol></>
);

const AttendanceCheckIn: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const scanned = params.get('t') || '';
  const { isAuthenticated, loading, user } = useAuth();
  const [ticket, setTicket] = useState<string>(scanned.startsWith('k.') ? scanned : '');
  const [ticketErr, setTicketErr] = useState<{ text: string; code?: string } | null>(null);
  const [state, setState] = useState<State>({ kind: 'working', text: 'Checking you in…' });
  const started = useRef(false);

  // 1. Turn the scanned code into a ticket at once, logged in or not.
  useEffect(() => {
    if (!scanned) return;
    if (scanned.startsWith('k.')) { setTicket(scanned); return; }
    let alive = true;
    studentRulesApi.scan(scanned)
      .then(({ ticket: tk }) => {
        if (!alive) return;
        setTicket(tk);
        // Keep the ticket in the address, so a reload or the trip through the login page keeps it.
        setParams({ t: tk }, { replace: true });
      })
      .catch((e) => { if (alive) setTicketErr(errOf(e)); });
    return () => { alive = false; };
  }, [scanned, setParams]);

  const run = useCallback(async () => {
    if (!ticket) return;
    const send = (extra: { lat?: number; lng?: number } = {}) => studentRulesApi.checkIn({ token: ticket, deviceId: deviceId(), ...extra });
    setState({ kind: 'working', text: 'Checking you in…' });
    try {
      setState({ kind: 'done', result: await send() });
    } catch (e: any) {
      const er = errOf(e);
      if (er.code === 'NEED_LOCATION') {
        setState({ kind: 'working', text: 'Confirming you are in the office… allow location if your phone asks.' });
        try {
          const loc = await getLocation();
          setState({ kind: 'done', result: await send(loc) });
        } catch (e2: any) {
          setState({ kind: 'error', ...errOf(e2) });
        }
        return;
      }
      setState({ kind: 'error', ...er });
    }
  }, [ticket]);

  // 2. Once logged in and the ticket is ready, check in.
  useEffect(() => {
    if (loading || !isAuthenticated || started.current) return;
    if (!scanned) { setState({ kind: 'error', text: 'This link has no attendance code. Scan the QR code on the classroom screen.' }); return; }
    if (ticketErr) { setState({ kind: 'error', ...ticketErr }); return; }
    if (!ticket) return;
    started.current = true;
    run();
  }, [loading, isAuthenticated, scanned, ticket, ticketErr, run]);

  if (loading) return <Check busy title="Loading…" />;

  if (!isAuthenticated) {
    // Come straight back here after logging in, with the ticket (valid 15 minutes) still in the link.
    const next = `/attendance/check-in?t=${encodeURIComponent(ticket || scanned)}`;
    return (
      <Check icon={ticketErr ? 'triangle-exclamation' : 'user-lock'} tone={ticketErr ? 'bad' : ''} title="Log in to mark attendance"
        sub={ticketErr ? ticketErr.text : 'Your scan is saved for 15 minutes. Log in on this phone and you come straight back here to be checked in. You do not need to scan again.'}
        act={<><Link to={`/login?next=${encodeURIComponent(next)}`} className="su-btn">Log in</Link>{isIos() && !ticketErr && <small>On iPhone the camera opens Safari. Log in here once and Safari remembers you next time.</small>}</>}>
        {ticketErr && <HowTo />}
      </Check>
    );
  }

  const mine = <Link to="/my-attendance" className="su-btn quiet">See my attendance</Link>;

  if (state.kind === 'working') return <Check busy title={state.text} />;

  if (state.kind === 'done') {
    const r = state.result;
    const title = r.action === 'in' ? `Checked in at ${r.time}` : r.action === 'out' ? `Checked out at ${r.time}` : 'Already done';
    return (
      <Check icon={r.action === 'in' ? (r.late ? 'clock' : 'check') : r.action === 'out' ? 'person-walking-arrow-right' : 'circle-info'} tone={r.action === 'in' ? (r.late ? 'warn' : 'ok') : r.action === 'out' ? 'ok' : ''} title={title}
        sub={<>
          {r.action === 'in' && <>{r.late ? 'You are marked present, but late today.' : `You are marked present, ${r.name || user?.firstName || ''}.`}</>}
          {r.action === 'out' && <>You were in from {r.inTime} to {r.time}. See you tomorrow.</>}
          {r.action === 'already' && r.message}
        </>} act={mine}>
        <h2>Today</h2>
        <dl className="ck-facts">
          <div><dt>Status</dt><dd>{r.action === 'out' ? 'Checked out' : r.action === 'already' ? 'Already marked' : r.late ? 'Present, late' : 'Present'}</dd></div>
          {(r.inTime || r.action === 'in') && <div><dt>In</dt><dd>{r.inTime || r.time}</dd></div>}
          {r.action === 'out' && <div><dt>Out</dt><dd>{r.time}</dd></div>}
        </dl>
        {r.action === 'in' && r.checkOutExpected && <div className="su-note warn"><Icon name="bell" /><div>Remember to scan again when you leave.</div></div>}
      </Check>
    );
  }

  const network = state.code === 'NOT_OFFICE_NETWORK';
  const offline = state.code === 'OFFLINE';
  const rescan = state.code === 'QR_EXPIRED' || state.code === 'QR_INVALID' || !scanned;
  const canRetry = !!ticket && !rescan && !['PHONE_USED', 'WRONG_BATCH', 'NOT_STUDENT', 'NO_BATCH', 'OFF'].includes(state.code || '');
  const retry = canRetry && <button type="button" className="su-btn" onClick={run}>Try again</button>;

  if (network) return (
    <Check icon="wifi" tone="warn" title="Connect to the office Wi-Fi" sub="Attendance is marked only from the office Wi-Fi. Your phone is not on it right now." act={<>{retry}{mine}</>}>
      <h2>What to do</h2>
      <ol className="ck-steps">
        <li>Turn off mobile data.</li>
        <li>Connect to the office Wi-Fi.</li>
        {isIos() ? <>
          <li>On iPhone, open Settings, then Wi-Fi. Tap the info button next to the office Wi-Fi and turn off “Limit IP Address Tracking”.</li>
          <li>If you use iCloud+, open Settings, your name, iCloud, and turn Private Relay off.</li>
        </> : <li>Turn off any VPN app.</li>}
        <li>Come back here and tap Try again.</li>
      </ol>
    </Check>
  );
  const early = state.code === 'TOO_EARLY';
  return (
    <Check icon={offline ? 'plug-circle-xmark' : early ? 'clock' : 'triangle-exclamation'} tone={offline || early ? 'warn' : 'bad'}
      title={offline ? 'No internet' : early ? 'Too early to check out' : 'Not checked in'}
      sub={<>{state.text}{rescan && scanned ? ' Open your camera and scan the code on the screen again.' : ''}</>} act={<>{retry}{mine}</>}>
      {rescan && <HowTo />}
    </Check>
  );
};

export default AttendanceCheckIn;
