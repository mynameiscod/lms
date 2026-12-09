import React, { useCallback, useEffect, useState } from 'react';
import { collegeDataApi, cdErr, Upload, fmtWhen } from '../../api/collegeDataApi';
import { Modal, Perms } from './shared';

const METHOD: Record<string, string> = { excel: 'Excel / CSV', paste: 'Paste', json: 'JSON', api: 'API' };

const UploadDetail: React.FC<{ id: string; perms: Perms; onClose: () => void; onShow: () => void; onUndone: () => void }> = ({ id, perms, onClose, onShow, onUndone }) => {
  const [u, setU] = useState<Upload | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { collegeDataApi.upload(id).then(setU).catch((e) => setErr(cdErr(e))); }, [id]);
  const undo = async () => {
    if (!window.confirm('Undo this upload? Contacts it added are deleted — except ones that were since messaged, edited, converted or also came from another upload.')) return;
    setBusy(true);
    try { const r = await collegeDataApi.undoUpload(id); window.alert(`${r.deleted} contact(s) removed, ${r.kept} kept.`); onUndone(); } catch (e) { setErr(cdErr(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title={u ? (u.fileName || METHOD[u.method]) : 'Upload'} onClose={onClose} wide>
      {err && <p className="inc-bad">{err}</p>}
      {u && (
        <>
          <div className="inc-kv">
            <span>Got data from</span><b>{u.source}</b>
            <span>How</span><b>{METHOD[u.method]}{u.apiKeyName ? ` (key: ${u.apiKeyName})` : ''}</b>
            <span>When</span><b>{fmtWhen(u.createdAt)}{u.byName ? ` · ${u.byName}` : ''}</b>
            <span>Rows</span><b>{u.counts.total}</b>
            <span>Added</span><b className="inc-green">{u.counts.added}</b>
            <span>Already there</span><b>{u.counts.updated} <span className="emp-muted cd-small">(details filled in, source added)</span></b>
            <span>Repeated in the file</span><b>{u.counts.duplicates}</b>
            <span>Rejected</span><b className={u.counts.rejected ? 'inc-bad' : ''}>{u.counts.rejected}</b>
            {u.status === 'undone' && <><span>Undone</span><b>{u.undoneCount} removed, {u.keptCount} kept</b></>}
          </div>
          {!!u.rejected?.length && (
            <>
              <h3 className="inc-h3">Rejected rows {u.counts.rejected > u.rejected.length ? `(first ${u.rejected.length})` : ''}</h3>
              <div className="emp-table-wrap cd-rejects">
                <table className="emp-table"><thead><tr><th>Row</th><th>Why</th><th>Data</th></tr></thead>
                  <tbody>{u.rejected.map((r, i) => <tr key={i}><td>{r.row}</td><td>{r.reason}</td><td className="cd-small">{r.data}</td></tr>)}</tbody>
                </table>
              </div>
            </>
          )}
          <div className="inc-modal-actions">
            {u.status !== 'undone' && <button type="button" className="emp-btn ghost" onClick={onShow}>See these contacts</button>}
            {perms.canManage && u.status !== 'undone' && <button type="button" className="emp-btn danger" disabled={busy} onClick={undo}>Undo upload</button>}
          </div>
        </>
      )}
    </Modal>
  );
};

const UploadsTab: React.FC<{ perms: Perms; openId?: string; onShow: (id: string) => void; onChanged: () => void }> = ({ perms, openId, onShow, onChanged }) => {
  const [rows, setRows] = useState<Upload[] | null>(null);
  const [open, setOpen] = useState(openId || '');
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setRows(await collegeDataApi.uploads()); } catch (e) { setErr(cdErr(e)); } }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="emp-card">
      {err && <p className="inc-bad">{err}</p>}
      {!rows ? <p className="emp-muted">Loading…</p> : !rows.length ? <p className="emp-empty">No uploads yet.</p> : (
        <div className="emp-table-wrap">
          <table className="emp-table">
            <thead><tr><th>When</th><th>File / how</th><th>Got data from</th><th>College</th><th className="num">Added</th><th className="num">Already there</th><th className="num">Rejected</th><th /></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u._id} className={`click ${u.status === 'undone' ? 'inc-dim' : ''}`} onClick={() => setOpen(u._id)}>
                  <td>{fmtWhen(u.createdAt)}<div className="emp-muted cd-small">{u.byName || u.apiKeyName}</div></td>
                  <td>{u.fileName || METHOD[u.method]}</td>
                  <td>{u.source}</td>
                  <td>{u.collegeName || <span className="emp-muted">from the rows</span>}</td>
                  <td className="num">{u.counts.added}</td>
                  <td className="num">{u.counts.updated}</td>
                  <td className="num">{u.counts.rejected}</td>
                  <td>{u.status === 'undone' ? <span className="emp-badge grey">Undone</span> : u.status === 'open' ? <span className="emp-badge amber">Not finished</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <UploadDetail id={open} perms={perms} onClose={() => setOpen('')} onShow={() => onShow(open)} onUndone={() => { setOpen(''); load(); onChanged(); }} />}
    </div>
  );
};

export default UploadsTab;
