import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FollowUpAlerts, leadAlertsApi, LogPage, Person, Screen, Settings, Template } from './leadAlertsApi';
import './LeadAlerts.css';

/**
 * Lead Alerts (/lead-alerts) — when a lead is assigned, who hears about it, how, and what happens
 * if nobody calls. Everything starts OFF; WhatsApp costs money per message, so it has its own
 * switch, a monthly limit and a running cost. Server: services/leadAlertService.ts.
 */

type Tab = 'settings' | 'people' | 'log';

const SUGGESTED = {
  name: 'lead_alert',
  body: 'Hi {{1}}, CRM alert: {{2}}. Please open the lead and follow up.',
  button: 'Open in CRM',
  url: `${typeof window !== 'undefined' ? window.location.origin : 'https://platform.codebegun.com'}/{{1}}`,
};

const istToday = (back = 0) => new Date(Date.now() + 5.5 * 3600_000 - back * 86_400_000).toISOString().slice(0, 10);
const rupees = (n: number) => `₹${(Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const fmtTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; big?: boolean }> = ({ checked, onChange, label, disabled, big }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
    className={`lal-switch${checked ? ' on' : ''}${big ? ' big' : ''}`} onClick={() => onChange(!checked)}>
    <span className="lal-knob" />
  </button>
);

const CHANNEL_ICON: Record<string, string> = { inapp: 'bi-window-stack', push: 'bi-phone-vibrate', email: 'bi-envelope', whatsapp: 'bi-whatsapp' };
const CHANNEL_LABEL: Record<string, string> = { inapp: 'In-app', push: 'Push', email: 'Email', whatsapp: 'WhatsApp' };
const STATUS_LABEL: Record<string, string> = { sent: 'Sent', failed: 'Failed', held: 'Waiting (quiet hours)', skipped: 'Not sent', released: 'Sent in summary' };

const LeadAlerts: React.FC = () => {
  const [tab, setTab] = useState<Tab>('settings');
  const [screen, setScreen] = useState<Screen | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ channel: string; status: string; error?: string; to?: string }[] | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await leadAlertsApi.get();
      setScreen(s); setDraft(s.settings);
    } catch (e: any) { setMsg({ type: 'err', text: e.message }); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const dirty = useMemo(() => !!screen && !!draft && JSON.stringify(pick(screen.settings)) !== JSON.stringify(pick(draft)), [screen, draft]);

  const set = <K extends keyof Settings>(k: K, v: Partial<Settings[K]> | Settings[K]) =>
    setDraft((d) => (d ? { ...d, [k]: typeof v === 'object' && v !== null ? { ...(d[k] as any), ...(v as any) } : v } : d));

  const save = async (override?: Settings) => {
    const s = override || draft;
    if (!s) return;
    setSaving(true); setMsg(null);
    try {
      const r = await leadAlertsApi.save(s);
      setScreen(r.data); setDraft(r.data.settings);
      setMsg({ type: 'ok', text: r.message });
    } catch (e: any) { setMsg({ type: 'err', text: e.message }); } finally { setSaving(false); }
  };

  const runTest = async () => {
    setTesting(true); setTestResult(null);
    try { setTestResult(await leadAlertsApi.test()); } catch (e: any) { setMsg({ type: 'err', text: e.message }); } finally { setTesting(false); }
  };

  if (loading) return <div className="lal-page"><div className="lal-empty">Loading lead alerts…</div></div>;
  if (!screen || !draft) return <div className="lal-page"><div className="lal-msg err">{msg?.text || 'Could not load lead alerts'}</div></div>;

  const tpl = screen.templates.find((t) => t._id === draft.whatsapp.templateId) || null;
  const approved = screen.templates.filter((t) => t.status === 'APPROVED');
  const usagePct = screen.usage.limit ? Math.min(100, Math.round((screen.usage.sent / screen.usage.limit) * 100)) : 100;

  return (
    <div className="lal-page">
      <header className="lal-head">
        <div>
          <h1>Lead Alerts</h1>
          <p>When a lead is assigned, tell the counsellor at once — and if nobody calls, remind them and then their manager.</p>
        </div>
      </header>

      <nav className="lal-tabs" role="tablist" aria-label="Lead alerts">
        {([['settings', 'Settings', 'bi-sliders'], ['people', 'Counsellors', 'bi-people'], ['log', 'Delivery log', 'bi-list-check']] as [Tab, string, string][]).map(([k, l, i]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`lal-tab${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>
            <i className={`bi ${i}`} aria-hidden /> {l}
          </button>
        ))}
      </nav>

      {msg && <div className={`lal-msg ${msg.type}`} role="status">{msg.text}<button type="button" aria-label="Close" onClick={() => setMsg(null)}><i className="bi bi-x-lg" /></button></div>}

      {tab === 'settings' && (
        <>
          <section className={`lal-master${screen.settings.enabled ? ' on' : ''}`}>
            <div className="lal-master-text">
              <span className={`lal-state${screen.settings.enabled ? ' on' : ''}`}>{screen.settings.enabled ? 'ON' : 'OFF'}</span>
              <div>
                <h2>{screen.settings.enabled ? 'Lead alerts are on' : 'Lead alerts are off'}</h2>
                <p>{screen.settings.enabled
                  ? `Counsellors get alerts by the channels below.${screen.settings.enabledAt ? ` On since ${fmtTime(screen.settings.enabledAt)}.` : ''}`
                  : 'Counsellors only see the bell and a short popup, as before. Set everything up below, try it with "Send me a test", then switch it on.'}</p>
              </div>
            </div>
            <div className="lal-master-actions">
              <button type="button" className="lal-btn" onClick={runTest} disabled={testing}><i className="bi bi-send" aria-hidden /> {testing ? 'Sending…' : 'Send me a test'}</button>
              <button type="button" className={`lal-btn ${screen.settings.enabled ? 'danger' : 'primary'}`} disabled={saving}
                onClick={() => save({ ...draft, enabled: !screen.settings.enabled })}>
                {screen.settings.enabled ? 'Switch off' : 'Switch on'}
              </button>
            </div>
          </section>

          {testResult && (
            <div className="lal-test" role="status">
              <b>Test sent to you</b> (uses the channels switched on below, even while alerts are off):
              <ul>
                {testResult.map((r, i) => (
                  <li key={i} className={r.status}>
                    <i className={`bi ${CHANNEL_ICON[r.channel]}`} aria-hidden /> {CHANNEL_LABEL[r.channel]}: <b>{STATUS_LABEL[r.status] || r.status}</b>
                    {r.to && <span> · {r.to}</span>}{r.error && <span className="lal-err"> · {r.error}</span>}
                  </li>
                ))}
              </ul>
              {dirty && <p className="lal-muted">You have unsaved changes: the test used the saved settings.</p>}
            </div>
          )}

          <section className="lal-card">
            <h2>How counsellors are alerted</h2>
            <p className="lal-muted">Every alert also goes to the bell. A bulk assignment is one alert per person, not one per lead.</p>
            <div className="lal-channels">
              <ChannelRow icon="bi-volume-up" title="Sound + popup that stays" free
                text="A chime, and the popup stays until they open or close it. The tab title blinks when the CRM is in the background."
                checked={draft.channels.sound} onChange={(v) => set('channels', { sound: v })} />
              <ChannelRow icon="bi-phone-vibrate" title="Push notification" free
                text="On phone and desktop, even with the CRM closed. Each counsellor taps “Turn on” once per device (see the Counsellors tab)."
                checked={draft.channels.push} onChange={(v) => set('channels', { push: v })} />
              <ChannelRow icon="bi-envelope" title="Email" free
                text="To their login email, with an Open lead button."
                checked={draft.channels.email} onChange={(v) => set('channels', { email: v })} />
              <ChannelRow icon="bi-whatsapp" title="WhatsApp" paid
                text="An approved template to their WhatsApp number. Paid per message by Meta — set a monthly limit below."
                checked={draft.channels.whatsapp} onChange={(v) => set('channels', { whatsapp: v })}
                disabled={!approved.length && !draft.channels.whatsapp}
                note={!approved.length ? 'Needs an approved WhatsApp template first (WhatsApp → Templates).' : undefined} />
            </div>
          </section>

          <section className={`lal-card${draft.channels.whatsapp ? '' : ' dim'}`}>
            <div className="lal-row">
              <h2><i className="bi bi-whatsapp lal-wa" aria-hidden /> WhatsApp cost control</h2>
              <span className="lal-pill paid">Paid</span>
            </div>
            <div className="lal-usage" aria-label="WhatsApp this month">
              <div className="lal-usage-top">
                <span>This month: <b>{screen.usage.sent.toLocaleString('en-IN')}</b> of {screen.usage.limit.toLocaleString('en-IN')} messages</span>
                <span>about <b>{rupees(screen.usage.cost)}</b></span>
              </div>
              <div className="lal-bar"><span style={{ width: `${usagePct}%` }} className={usagePct >= 90 ? 'hot' : ''} /></div>
            </div>
            <div className="lal-grid">
              <label className="lal-field wide">
                <span>Template</span>
                <select value={draft.whatsapp.templateId || ''} onChange={(e) => set('whatsapp', { templateId: e.target.value || null })}>
                  <option value="">Choose an approved template…</option>
                  {screen.templates.map((t) => <option key={t._id} value={t._id} disabled={t.status !== 'APPROVED'}>{t.name} ({t.language}) — {t.category}{t.status !== 'APPROVED' ? ` · ${t.status}` : ''}</option>)}
                </select>
              </label>
              <label className="lal-field">
                <span>Monthly limit (messages)</span>
                <input type="number" min={0} step={100} value={draft.whatsapp.monthlyLimit} onChange={(e) => set('whatsapp', { monthlyLimit: Number(e.target.value) })} />
                <small>When reached, WhatsApp stops for the month; the free channels carry on and admins are told.</small>
              </label>
              <label className="lal-field">
                <span>Price per message (₹, incl. GST)</span>
                <input type="number" min={0} step={0.01} value={draft.whatsapp.pricePerMessage} onChange={(e) => set('whatsapp', { pricePerMessage: Number(e.target.value) })} />
                <small>For the cost shown here. Meta's India utility rate is about ₹0.115 + 18% GST.</small>
              </label>
            </div>
            {tpl && <TemplateCheck t={tpl} />}
            <label className="lal-check">
              <input type="checkbox" checked={draft.whatsapp.onEscalations} onChange={(e) => set('whatsapp', { onEscalations: e.target.checked })} />
              <span>Also send reminders and manager alerts by WhatsApp <span className="lal-muted">(off: WhatsApp only for the first “new lead” alert)</span></span>
            </label>
            <details className="lal-suggest">
              <summary>Template wording to submit to Meta</summary>
              <dl>
                <dt>Name</dt><dd><code>{SUGGESTED.name}</code></dd>
                <dt>Category</dt><dd><b>Utility</b> — keep it plain, or Meta may charge it as Marketing (about 7× the price).</dd>
                <dt>Body</dt><dd><code>{SUGGESTED.body}</code> <span className="lal-muted">{'{{1}}'} = counsellor's first name, {'{{2}}'} = what happened, e.g. “a new lead, Priya (Java Full Stack, from website), is assigned to you”.</span></dd>
                <dt>Button</dt><dd>Visit website, “{SUGGESTED.button}”, dynamic URL <code>{SUGGESTED.url}</code> <span className="lal-muted">({'{{1}}'} becomes the lead's page, e.g. leads/…)</span></dd>
              </dl>
            </details>
          </section>

          <section className="lal-card">
            <h2>If nobody calls</h2>
            <p className="lal-muted">The clock stops as soon as the counsellor logs a call, note, message or stage change on the lead. Only leads assigned after alerts were switched on are checked.</p>
            <div className="lal-esc">
              <div className="lal-esc-row">
                <Switch checked={draft.escalation.remindOn} onChange={(v) => set('escalation', { remindOn: v })} label="Remind the counsellor" />
                <div className="lal-esc-text"><b>Remind the counsellor</b> after
                  <input type="number" min={5} max={1440} value={draft.escalation.remindAfterMin} aria-label="Remind after minutes" disabled={!draft.escalation.remindOn}
                    onChange={(e) => set('escalation', { remindAfterMin: Number(e.target.value) })} /> minutes</div>
              </div>
              <div className="lal-esc-row">
                <Switch checked={draft.escalation.managerOn} onChange={(v) => set('escalation', { managerOn: v })} label="Tell the team manager" />
                <div className="lal-esc-text"><b>Tell their team manager</b> after
                  <input type="number" min={5} max={1440} value={draft.escalation.managerAfterMin} aria-label="Tell manager after minutes" disabled={!draft.escalation.managerOn}
                    onChange={(e) => set('escalation', { managerAfterMin: Number(e.target.value) })} /> minutes
                  <small>The manager comes from Sales Teams. Someone not in a team is noted in the log instead.</small></div>
              </div>
              <div className="lal-esc-row">
                <Switch checked={draft.escalation.reassignOn} onChange={(v) => set('escalation', { reassignOn: v })} label="Reassign button" disabled={!draft.escalation.managerOn} />
                <div className="lal-esc-text"><b>Reassign button</b> in the manager's alert <small>opens the lead with the Reassign box ready.</small></div>
              </div>
            </div>
          </section>

          <FollowUpCard fu={draft.followUps} waReady={approved.length > 0 && !!draft.whatsapp.templateId} onChange={(v) => set('followUps', v)} />

          <section className="lal-card">
            <div className="lal-row">
              <h2>When a lead replies on WhatsApp</h2>
              <Switch checked={draft.replies?.on !== false} onChange={(v) => set('replies', { on: v })} label="Tell the lead owner when a lead replies on WhatsApp" />
            </div>
            <p className="lal-muted">The lead's owner gets a bell and a popup with what the lead wrote and which of our messages they answered{draft.enabled && draft.channels.push ? ', plus a push notification' : ''}. It opens the lead. More messages within 10 minutes update the same alert; while the bot is chatting, only the first reply alerts. Never by email or WhatsApp.</p>
          </section>

          <section className="lal-card">
            <div className="lal-row">
              <h2>Quiet hours</h2>
              <Switch checked={draft.quiet.on} onChange={(v) => set('quiet', { on: v })} label="Quiet hours" />
            </div>
            <p className="lal-muted">During these hours (India time) push, email and WhatsApp wait, then go out as one morning summary per person. The bell still shows everything.</p>
            <div className="lal-quiet">
              <label>From <input type="time" value={draft.quiet.start} disabled={!draft.quiet.on} onChange={(e) => set('quiet', { start: e.target.value })} /></label>
              <label>to <input type="time" value={draft.quiet.end} disabled={!draft.quiet.on} onChange={(e) => set('quiet', { end: e.target.value })} /></label>
            </div>
          </section>

          <div className={`lal-savebar${dirty ? ' show' : ''}`}>
            <span>{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>
            <div>
              {dirty && <button type="button" className="lal-btn" onClick={() => setDraft(screen.settings)} disabled={saving}>Undo</button>}
              <button type="button" className="lal-btn primary" onClick={() => save()} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save changes'}</button>
            </div>
          </div>
        </>
      )}

      {tab === 'people' && <People people={screen.counsellors} pushOn={draft.channels.push} waOn={draft.channels.whatsapp} onSaved={load} onError={(t) => setMsg({ type: 'err', text: t })} />}
      {tab === 'log' && <DeliveryLog people={screen.counsellors} />}
    </div>
  );
};

const pick = (s: Settings) => {
  const { onAt, ...followUps } = s.followUps || ({} as Settings['followUps']);
  return { enabled: s.enabled, channels: s.channels, whatsapp: { ...s.whatsapp, templateId: s.whatsapp.templateId ? String(s.whatsapp.templateId) : null }, escalation: s.escalation, quiet: s.quiet, replies: { on: s.replies?.on !== false }, followUps };
};

/** Follow-up alerts: works even while the master switch is off. */
const FollowUpCard: React.FC<{ fu: FollowUpAlerts; waReady: boolean; onChange: (v: Partial<FollowUpAlerts>) => void }> = ({ fu, waReady, onChange }) => (
  <section className={`lal-card${fu.on ? '' : ' dim'}`}>
    <div className="lal-row">
      <h2><i className="bi bi-clock-history" aria-hidden /> Follow-up alerts</h2>
      <Switch checked={fu.on} onChange={(v) => onChange({ on: v })} label="Follow-up alerts" />
    </div>
    <p className="lal-muted">The lead's owner is told before a follow-up is due and when it is overdue. Only open leads (not Lost or Enrolled). Works even while the lead alerts above are off. A follow-up moved to a new time is alerted again at the new time.</p>
    <div className="lal-esc">
      <div className="lal-esc-row">
        <Switch checked={fu.soonOn} onChange={(v) => onChange({ soonOn: v })} label="Before it is due" disabled={!fu.on} />
        <div className="lal-esc-text"><b>Before it is due</b>,
          <input type="number" min={5} max={120} value={fu.soonMin} aria-label="Minutes before the follow-up" disabled={!fu.on || !fu.soonOn}
            onChange={(e) => onChange({ soonMin: Number(e.target.value) })} /> minutes ahead</div>
      </div>
      <div className="lal-esc-row">
        <Switch checked={fu.overdueOn} onChange={(v) => onChange({ overdueOn: v })} label="When it is overdue" disabled={!fu.on} />
        <div className="lal-esc-text"><b>When it is overdue</b>,
          <input type="number" min={0} max={1440} value={fu.overdueAfterMin} aria-label="Minutes after the follow-up time" disabled={!fu.on || !fu.overdueOn}
            onChange={(e) => onChange({ overdueAfterMin: Number(e.target.value) })} /> minutes after its time
          <small>Not if they called, or set a new follow-up date, before then.</small></div>
      </div>
      <div className="lal-esc-row">
        <Switch checked={fu.morningOn} onChange={(v) => onChange({ morningOn: v })} label="Morning list" disabled={!fu.on} />
        <div className="lal-esc-text"><b>Morning list</b> at
          <input type="time" value={fu.morningAt} aria-label="Morning list time" disabled={!fu.on || !fu.morningOn}
            onChange={(e) => onChange({ morningAt: e.target.value })} />
          <small>“4 due today, 7 overdue”, once each working day. Older overdue follow-ups are only in this list, not popups.</small></div>
      </div>
      <div className="lal-esc-row">
        <Switch checked={fu.managerOn} onChange={(v) => onChange({ managerOn: v })} label="Tell the team manager" disabled={!fu.on} />
        <div className="lal-esc-text"><b>Tell their team manager</b> if still overdue after
          <input type="number" min={15} max={1440} value={fu.managerAfterMin} aria-label="Tell manager after minutes" disabled={!fu.on || !fu.managerOn}
            onChange={(e) => onChange({ managerAfterMin: Number(e.target.value) })} /> minutes</div>
      </div>
    </div>
    <div className="lal-fu-ch">
      <span className="lal-muted">Besides the bell and popup, also by:</span>
      <label className="lal-check"><input type="checkbox" checked={fu.push} disabled={!fu.on} onChange={(e) => onChange({ push: e.target.checked })} /> <span>Push <span className="lal-pill free">Free</span></span></label>
      <label className="lal-check"><input type="checkbox" checked={fu.email} disabled={!fu.on} onChange={(e) => onChange({ email: e.target.checked })} /> <span>Email <span className="lal-pill free">Free</span></span></label>
      <label className="lal-check" title={waReady ? '' : 'Choose an approved WhatsApp template in WhatsApp cost control first'}>
        <input type="checkbox" checked={fu.whatsapp} disabled={!fu.on || (!waReady && !fu.whatsapp)} onChange={(e) => onChange({ whatsapp: e.target.checked })} /> <span>WhatsApp <span className="lal-pill paid">Paid</span></span>
      </label>
    </div>
  </section>
);

const ChannelRow: React.FC<{ icon: string; title: string; text: string; checked: boolean; onChange: (v: boolean) => void; free?: boolean; paid?: boolean; disabled?: boolean; note?: string }> = (p) => (
  <div className={`lal-channel${p.checked ? ' on' : ''}`}>
    <span className={`lal-ch-ic${p.paid ? ' paid' : ''}`}><i className={`bi ${p.icon}`} aria-hidden /></span>
    <div className="lal-ch-text">
      <b>{p.title} {p.free && <span className="lal-pill free">Free</span>}{p.paid && <span className="lal-pill paid">Paid</span>}</b>
      <span>{p.text}</span>
      {p.note && <span className="lal-note">{p.note}</span>}
    </div>
    <Switch checked={p.checked} onChange={p.onChange} label={p.title} disabled={p.disabled} />
  </div>
);

const TemplateCheck: React.FC<{ t: Template }> = ({ t }) => {
  const warn: string[] = [];
  if (t.category !== 'UTILITY') warn.push(`It is a ${t.category} template — Meta charges Marketing at about 7× the Utility price.`);
  if (t.variables < 2) warn.push(`It has ${t.variables} variable${t.variables === 1 ? '' : 's'}: the alert text goes in {{2}}, so without it the message cannot say which lead.`);
  if (!t.urlButton) warn.push('It has no dynamic link button, so the counsellor cannot tap straight to the lead.');
  return (
    <div className={`lal-tplcheck${warn.length ? ' warn' : ''}`}>
      <p className="lal-tplbody">{t.body}</p>
      {warn.length ? <ul>{warn.map((w) => <li key={w}>{w}</li>)}</ul> : <p className="lal-ok"><i className="bi bi-check-circle-fill" aria-hidden /> Fits: Utility, two variables and a link button.</p>}
    </div>
  );
};

const People: React.FC<{ people: Person[]; pushOn: boolean; waOn: boolean; onSaved: () => void; onError: (t: string) => void }> = ({ people, pushOn, waOn, onSaved, onError }) => {
  const [numbers, setNumbers] = useState<Record<string, string>>(() => Object.fromEntries(people.map((p) => [p._id, p.whatsapp])));
  const [busy, setBusy] = useState<string>('');
  const [saved, setSaved] = useState<string>('');
  useEffect(() => { setNumbers(Object.fromEntries(people.map((p) => [p._id, p.whatsapp]))); }, [people]);
  const saveNumber = async (p: Person) => {
    if ((numbers[p._id] || '') === (p.whatsapp || '')) return;
    setBusy(p._id);
    try { await leadAlertsApi.savePerson(p._id, { whatsapp: numbers[p._id] || '' }); setSaved(p._id); setTimeout(() => setSaved(''), 2000); onSaved(); }
    catch (e: any) { onError(e.message); setNumbers((n) => ({ ...n, [p._id]: p.whatsapp })); } finally { setBusy(''); }
  };
  const toggle = async (p: Person, off: boolean) => {
    setBusy(p._id);
    try { await leadAlertsApi.savePerson(p._id, { whatsappOff: off }); onSaved(); } catch (e: any) { onError(e.message); } finally { setBusy(''); }
  };
  const allowed = people.filter((p) => p.devices > 0).length;
  return (
    <section className="lal-card">
      <div className="lal-row">
        <h2>Counsellors</h2>
        <span className="lal-muted">{allowed} of {people.length} have allowed notifications on a device</span>
      </div>
      <p className="lal-muted">
        Push: each person sees a “Get new-lead alerts on this device” box in the CRM and taps <b>Turn on</b> (once per phone or computer).
        {!pushOn && ' Push is switched off on the Settings tab.'}
        {' '}WhatsApp goes to the number here, or the phone on their profile if empty.
      </p>
      {people.length === 0 && <div className="lal-empty">No counsellors yet. Only Super Admin, System Admin and roles with “BDM” in the name can be assigned leads.</div>}
      <div className="lal-people">
        {people.map((p) => (
          <div key={p._id} className="lal-person">
            <div className="lal-p-name"><b>{p.name}</b><span>{p.roleName || ''}{p.email ? ` · ${p.email}` : ''}</span></div>
            <div className="lal-p-push">
              {p.devices > 0
                ? <span className="lal-badge ok"><i className="bi bi-phone-vibrate" aria-hidden /> {p.devices} device{p.devices === 1 ? '' : 's'}</span>
                : <span className="lal-badge none"><i className="bi bi-bell-slash" aria-hidden /> Not allowed yet</span>}
            </div>
            <label className="lal-p-wa">
              <span className="lal-sr">WhatsApp number for {p.name}</span>
              <input type="tel" value={numbers[p._id] || ''} placeholder={p.profilePhone ? `Profile: ${p.profilePhone}` : 'WhatsApp number'}
                onChange={(e) => setNumbers((n) => ({ ...n, [p._id]: e.target.value }))} onBlur={() => saveNumber(p)}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} disabled={busy === p._id} />
              {saved === p._id && <i className="bi bi-check-circle-fill lal-saved" aria-label="Saved" />}
            </label>
            <div className="lal-p-toggle">
              <Switch checked={!p.whatsappOff} onChange={(v) => toggle(p, !v)} label={`WhatsApp alerts for ${p.name}`} disabled={busy === p._id} />
              <span>{p.whatsappOff ? 'WhatsApp off' : waOn ? 'WhatsApp on' : 'WhatsApp on (channel off)'}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

const DeliveryLog: React.FC<{ people: Person[] }> = ({ people }) => {
  const [q, setQ] = useState({ from: istToday(6), to: istToday(), userId: '', channel: '', status: '', page: 1 });
  const [data, setData] = useState<LogPage | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setBusy(true); setErr('');
    leadAlertsApi.log(q).then((d) => { if (live) setData(d); }).catch((e) => live && setErr(e.message)).finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [q]);
  const upd = (patch: Partial<typeof q>) => setQ((x) => ({ ...x, ...patch, page: patch.page ?? 1 }));
  const totals = useMemo(() => {
    const t: Record<string, { sent: number; failed: number; other: number; cost: number }> = {};
    for (const c of data?.counts || []) {
      const r = (t[c.channel] = t[c.channel] || { sent: 0, failed: 0, other: 0, cost: 0 });
      if (c.status === 'sent' || c.status === 'released') r.sent += c.n; else if (c.status === 'failed') r.failed += c.n; else r.other += c.n;
      r.cost += c.cost;
    }
    return t;
  }, [data]);
  return (
    <section className="lal-card">
      <div className="lal-filters">
        <label>From <input type="date" value={q.from} max={q.to} onChange={(e) => upd({ from: e.target.value })} /></label>
        <label>To <input type="date" value={q.to} min={q.from} max={istToday()} onChange={(e) => upd({ to: e.target.value })} /></label>
        <label>Person
          <select value={q.userId} onChange={(e) => upd({ userId: e.target.value })}>
            <option value="">Everyone</option>
            {people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
          </select>
        </label>
        <label>Channel
          <select value={q.channel} onChange={(e) => upd({ channel: e.target.value })}>
            <option value="">All</option>
            {Object.entries(CHANNEL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Result
          <select value={q.status} onChange={(e) => upd({ status: e.target.value })}>
            <option value="">All</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>

      <div className="lal-sum">
        {['inapp', 'push', 'email', 'whatsapp'].map((c) => {
          const t = totals[c] || { sent: 0, failed: 0, other: 0, cost: 0 };
          return (
            <div key={c} className="lal-sum-item">
              <span className="lal-sum-h"><i className={`bi ${CHANNEL_ICON[c]}`} aria-hidden /> {CHANNEL_LABEL[c]}</span>
              <b>{t.sent}</b><span>sent</span>
              {t.failed > 0 && <em className="bad">{t.failed} failed</em>}
              {t.other > 0 && <em>{t.other} not sent / waiting</em>}
              {c === 'whatsapp' && t.cost > 0 && <em>≈ {rupees(t.cost)}</em>}
            </div>
          );
        })}
      </div>

      {err && <div className="lal-msg err">{err}</div>}
      {busy && !data && <div className="lal-empty">Loading…</div>}
      {data && data.rows.length === 0 && <div className="lal-empty">No alerts in these dates.</div>}
      {data && data.rows.length > 0 && (
        <div className="lal-log" aria-busy={busy}>
          <div className="lal-log-head" aria-hidden><span>When</span><span>Person</span><span>Alert</span><span>Channel</span><span>Result</span></div>
          {data.rows.map((r) => (
            <div key={r._id} className="lal-log-row">
              <span className="lal-l-when">{fmtTime(r.at)}</span>
              <span className="lal-l-who">{r.person}</span>
              <span className="lal-l-what"><em className={`lal-stage s-${r.stage}`}>{r.stageLabel}</em> {r.link ? <a href={r.link.replace(/[?&]reassign=1/, "")}>{r.title.replace(/^[^\p{L}\p{N}]+/u, '')}</a> : r.title}</span>
              <span className="lal-l-ch"><i className={`bi ${CHANNEL_ICON[r.channel]}`} aria-hidden /> {CHANNEL_LABEL[r.channel] || r.channel}{r.to ? <small>{r.to}</small> : null}</span>
              <span className="lal-l-res">
                <em className={`lal-status st-${r.status}`}>{STATUS_LABEL[r.status] || r.status}</em>
                {r.delivery && <small>WhatsApp: {r.delivery}</small>}
                {r.cost > 0 && <small>{rupees(r.cost)}</small>}
                {r.error && <small className="lal-err">{r.error}</small>}
              </span>
            </div>
          ))}
        </div>
      )}
      {data && data.pages > 1 && (
        <div className="lal-pager">
          <button type="button" className="lal-btn" disabled={q.page <= 1} onClick={() => upd({ page: q.page - 1 })}>Previous</button>
          <span>Page {data.page} of {data.pages} · {data.total} alerts</span>
          <button type="button" className="lal-btn" disabled={q.page >= data.pages} onClick={() => upd({ page: q.page + 1 })}>Next</button>
        </div>
      )}
    </section>
  );
};

export default LeadAlerts;
