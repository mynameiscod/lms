import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hrLettersApi, letterErr, LetterRow, statusLabel, statusTone } from '../../../api/hrLettersApi';

const fmt = (s?: string) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Every letter issued to one employee (including the offer that made them an employee). */
const EmployeeLetters: React.FC<{ employeeId: string; canManage: boolean }> = ({ employeeId, canManage }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<LetterRow[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    hrLettersApi.list({ employeeId }).then((r) => setRows(r.letters)).catch((e) => setErr(letterErr(e)));
  }, [employeeId]);

  return (
    <div className="emp-card">
      <h2>
        Letters
        {canManage && <button type="button" className="emp-btn sm" onClick={() => navigate(`/employees/letters?new=1&employee=${employeeId}&type=appointment`)}>+ New letter</button>}
      </h2>
      {err && <div className="emp-msg err">{err}</div>}
      {!rows ? <div className="emp-empty">Loading…</div> : !rows.length ? <div className="emp-empty">No letters issued yet.</div> : (
        <div className="emp-table-wrap">
          <table className="emp-table">
            <thead><tr><th>Letter</th><th>Role</th><th>Status</th><th>Ref</th><th>Date</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id} className="click" onClick={() => navigate(`/employees/letters/${r._id}`)}>
                  <td>{r.typeLabel}</td>
                  <td>{r.fields?.designation || '—'}</td>
                  <td><span className={`emp-badge ${statusTone(r.status, r.requiresAcceptance !== false)}`}>{statusLabel(r.status, r.requiresAcceptance !== false)}</span></td>
                  <td>{r.refNo || '—'}</td>
                  <td>{fmt(r.acceptedAt || r.sentAt || r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default EmployeeLetters;
