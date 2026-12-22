import React, { useEffect, useState } from 'react';
import Modal from '../../components/common/Modal';
import { leadApi } from '../../api';
import type { TvSettings } from './TvMode';

/** Live Dashboard → TV settings (admins). The daily call target is off until someone switches it on. */
const SLIDES: { key: keyof TvSettings['slides']; label: string }[] = [
  { key: 'team', label: 'Admissions today' }, { key: 'now', label: 'Right now' }, { key: 'board', label: 'Scoreboard' },
  { key: 'waiting', label: 'Waiting & arriving' }, { key: 'person', label: 'Each counsellor' },
];

const TvSettingsDialog: React.FC<{ open: boolean; onClose: () => void; onSaved: () => void }> = ({ open, onClose, onSaved }) => {
  const [s, setS] = useState<TvSettings | null>(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr('');
    leadApi.getLiveTvSettings().then((r: any) => {
      if (r?.success === false) throw new Error(r.message);
      setS(r.data);
    }).catch((e: any) => setErr(e?.message || 'Could not load the settings'));
  }, [open]);

  const save = async () => {
    if (!s) return;
    setSaving(true); setErr('');
    try {
      const r: any = await leadApi.saveLiveTvSettings(s);
      if (r?.success === false) throw new Error(r.message || 'Could not save');
      onSaved(); onClose();
    } catch (e: any) { setErr(e?.message || 'Could not save'); } finally { setSaving(false); }
  };
  const num = (v: string) => (v === '' ? 0 : Number(v));

  return (
    <Modal isOpen={open} onClose={onClose} title="TV mode settings" maxWidth="560px">
      {!s ? <p className="ll-muted">{err || 'Loading…'}</p> : (
        <div className="ll-tvset">
          <label className="ll-tvset-row">
            <input type="checkbox" checked={s.callTargetOn} onChange={(e) => setS({ ...s, callTargetOn: e.target.checked })} />
            <span><b>Daily call target</b><small>Shows each counsellor’s calls against a target on the “Right now” slide. Off: only the number of calls.</small></span>
          </label>
          {s.callTargetOn && (
            <label className="ll-tvset-field">Calls per counsellor per day
              <input type="number" min={1} max={500} value={s.callTarget || ''} onChange={(e) => setS({ ...s, callTarget: num(e.target.value) })} />
            </label>
          )}
          <label className="ll-tvset-field">Show “Idle” after this many minutes with nothing done in the app
            <input type="number" min={3} max={240} value={s.idleMin || ''} onChange={(e) => setS({ ...s, idleMin: num(e.target.value) })} />
          </label>
          <label className="ll-tvset-row">
            <input type="checkbox" checked={s.popupOn} onChange={(e) => setS({ ...s, popupOn: e.target.checked })} />
            <span><b>New lead popup</b><small>A big popup when a lead is given to someone. It closes when they call.</small></span>
          </label>
          <label className="ll-tvset-row">
            <input type="checkbox" checked={s.chimeOn} disabled={!s.popupOn} onChange={(e) => setS({ ...s, chimeOn: e.target.checked })} />
            <span><b>Chime with the popup</b><small>Plays on the TV after someone has clicked the page once.</small></span>
          </label>
          <fieldset className="ll-tvset-slides">
            <legend>Seconds each slide stays up</legend>
            {SLIDES.map((x) => (
              <label key={x.key}>{x.label}
                <input type="number" min={5} max={300} value={s.slides[x.key] || ''} onChange={(e) => setS({ ...s, slides: { ...s.slides, [x.key]: num(e.target.value) } })} />
              </label>
            ))}
          </fieldset>
          {err && <p className="ll-error ll-small">{err}</p>}
          <div className="ll-tvset-actions">
            <button type="button" className="ll-btn" onClick={onClose}>Cancel</button>
            <button type="button" className="ll-btn ll-btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default TvSettingsDialog;
