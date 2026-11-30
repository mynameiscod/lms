/**
 * Lead alerts on this device: Web Push sign-up (public/lead-alerts-sw.js), the alert chime and the
 * flashing tab title. Server: /lead-alerts (services/leadAlertService.ts).
 */
const base = () => process.env.REACT_APP_API_URL || '/api/v1';
const headers = () => {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = localStorage.getItem('token'); if (t) h.Authorization = `Bearer ${t}`;
  const x = localStorage.getItem('tenantId'); if (x) h['X-Tenant-Id'] = x;
  return h;
};
async function call(method: string, path: string, body?: any) {
  const r = await fetch(`${base()}${path}`, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.success === false) throw new Error(b.message || 'Failed');
  return b.data;
}

export interface AlertsMe { enabled: boolean; sound: boolean; push: boolean; publicKey: string; devices: number; counsellor: boolean }
export const fetchMe = (): Promise<AlertsMe> => call('GET', '/lead-alerts/me');

export const SW_URL = '/lead-alerts-sw.js';
export const SW_SCOPE = '/lead-alerts-sw/';

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const permission = (): NotificationPermission | 'unsupported' => (pushSupported() ? Notification.permission : 'unsupported');

const keyBytes = (b64: string) => {
  const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

/** The worker never controls a page, so `navigator.serviceWorker.ready` would wait forever: wait for this registration instead. */
function activated(reg: ServiceWorkerRegistration): Promise<void> {
  if (reg.active) return Promise.resolve();
  const sw = reg.installing || reg.waiting;
  if (!sw) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 10000);
    sw.addEventListener('statechange', () => { if (sw.state === 'activated') { clearTimeout(t); resolve(); } });
  });
}

const deviceName = () => {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${br} on ${os}`;
};

/**
 * Turn on push for this device. Asks the browser's permission only when `ask` (a click);
 * otherwise it just makes sure an already-allowed device is registered with the server.
 */
export async function enablePush(publicKey: string, ask: boolean): Promise<'on' | 'denied' | 'unsupported' | 'later' | 'error'> {
  if (!pushSupported() || !publicKey) return 'unsupported';
  try {
    let perm = Notification.permission;
    if (perm === 'default') {
      if (!ask) return 'later';
      perm = await Notification.requestPermission();
    }
    if (perm !== 'granted') return 'denied';
    const reg = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
    await activated(reg);
    const key = keyBytes(publicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub.options?.applicationServerKey, key)) { await sub.unsubscribe().catch(() => undefined); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const j: any = sub.toJSON();
    await call('POST', '/lead-alerts/push', { endpoint: j.endpoint, keys: j.keys, device: deviceName() });
    return 'on';
  } catch (e) {
    console.warn('[lead-alerts] push sign-up failed', e);
    return 'error';
  }
}

// ── Sound ───────────────────────────────────────────────────────────────────

let ctx: AudioContext | null = null;
/** Browsers only play sound after the person has clicked something on the page: unlock on the first click. */
export function unlockSound() {
  try {
    const C: any = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!C) return;
    if (!ctx) ctx = new C();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  } catch { /* no sound on this browser */ }
}

/** A short two-note chime (no audio file to load). */
export function playChime() {
  try {
    unlockSound();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    [[880, 0], [1318.5, 0.16]].forEach(([f, at]) => {
      const o = ctx!.createOscillator(); const g = ctx!.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + at);
      g.gain.exponentialRampToValueAtTime(0.25, now + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.45);
      o.connect(g).connect(ctx!.destination);
      o.start(now + at); o.stop(now + at + 0.5);
    });
  } catch { /* ignore */ }
}

// ── Tab title ───────────────────────────────────────────────────────────────

let flashTimer: any = null;
let savedTitle = '';
/** While there are unseen alerts and the tab is in the background, the title blinks "🔔 (n) New lead". */
export function flashTitle(count: number) {
  if (flashTimer) { clearInterval(flashTimer); flashTimer = null; document.title = savedTitle || document.title; }
  if (!count || !document.hidden) return;
  savedTitle = document.title;
  let on = false;
  flashTimer = setInterval(() => {
    if (!document.hidden) { clearInterval(flashTimer); flashTimer = null; document.title = savedTitle; return; }
    on = !on;
    document.title = on ? `🔔 (${count}) New lead${count === 1 ? '' : 's'}` : savedTitle;
  }, 1000);
}
