import React, { useEffect, useMemo, useState } from 'react';
import { collegeDataApi, cdErr, College, ImportCounts, ImportRow } from '../../api/collegeDataApi';

/**
 * Add data: Excel / CSV, paste, or JSON → match columns → check the first rows → import in chunks.
 * (API keys live under Settings & API.)
 */

type Method = 'excel' | 'paste' | 'json';
type FieldKey = 'name' | 'phone' | 'email' | 'branch' | 'passoutYear' | 'college' | 'tags' | 'extra' | '';
const FIELDS: { k: FieldKey; label: string }[] = [
  { k: 'name', label: 'Name' }, { k: 'phone', label: 'Phone' }, { k: 'email', label: 'Email' }, { k: 'branch', label: 'Branch' },
  { k: 'passoutYear', label: 'Passout year' }, { k: 'college', label: 'College' }, { k: 'tags', label: 'Tags' },
  { k: 'extra', label: 'Keep as extra info' }, { k: '', label: "Don't import" },
];
const GUESS: [RegExp, FieldKey][] = [
  [/mobile|phone|whats\s*app|contact\s*no|cell/i, 'phone'], [/e-?mail/i, 'email'], [/pass\s*_?out|year\s*of\s*pass|yop|graduat|batch\s*year/i, 'passoutYear'],
  [/branch|dept|department|stream|specializ/i, 'branch'], [/college|institut|university|campus/i, 'college'], [/tag/i, 'tags'],
  [/^(full\s*)?name$|student\s*name|candidate|^name/i, 'name'],
];
const guess = (h: string, taken: Set<string>): FieldKey => {
  for (const [rx, k] of GUESS) if (rx.test(h) && !taken.has(k)) return k;
  return 'extra';
};
const CHUNK = 1000;

/** Rows pasted from Excel / Google Sheets are tab-separated; a CSV paste is split on commas (respecting quotes). */
function splitPaste(text: string): string[][] {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const tab = lines.some((l) => l.includes('\t'));
  return lines.map((l) => {
    if (tab) return l.split('\t').map((c) => c.trim());
    const out: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  });
}

const ImportTab: React.FC<{ onDone: (importId: string) => void }> = ({ onDone }) => {
  const [method, setMethod] = useState<Method>('excel');
  const [colleges, setColleges] = useState<College[]>([]);
  const [collegeId, setCollegeId] = useState('');
  const [newCollege, setNewCollege] = useState('');
  const [source, setSource] = useState('');
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [paste, setPaste] = useState('');
  const [headerRow, setHeaderRow] = useState(true);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<FieldKey[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; totals?: ImportCounts } | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => { collegeDataApi.colleges().then(setColleges).catch(() => undefined); }, []);
  const setGrid = (h: string[], r: string[][]) => {
    setHeaders(h); setRows(r);
    const taken = new Set<string>();
    setMap(h.map((x) => { const g = guess(x, taken); if (g !== 'extra') taken.add(g); return g; }));
  };
  const reset = () => { setHeaders([]); setRows([]); setMap([]); setProgress(null); setErr(''); };

  const readFile = async (f: File, sheet?: string) => {
    setBusy(true); setErr('');
    try {
      const r = await collegeDataApi.parse(f, sheet);
      setFile(f); setFileName(r.fileName); setSheets(r.sheets);
      setGrid(r.headers, r.rows);
      if (r.truncated) setErr('Only the first 50,000 rows are read. Split the file to import the rest.');
    } catch (e) { setErr(cdErr(e)); } finally { setBusy(false); }
  };
  const readPaste = () => {
    const grid = splitPaste(paste);
    if (!grid.length) return setErr('Paste some rows first.');
    const width = Math.max(...grid.map((r) => r.length));
    const h = headerRow ? Array.from({ length: width }, (_, i) => grid[0][i] || `Column ${i + 1}`) : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
    setErr(''); setFileName('');
    return setGrid(h, (headerRow ? grid.slice(1) : grid).map((r) => Array.from({ length: width }, (_, i) => r[i] || '')));
  };
  const readJson = () => {
    try {
      let data = JSON.parse(paste);
      if (!Array.isArray(data)) data = data?.contacts || data?.data || data?.rows;
      if (!Array.isArray(data) || !data.length) throw new Error('Expected an array of objects, or { "contacts": [ … ] }.');
      const keys = [...new Set(data.slice(0, 200).flatMap((o: any) => (o && typeof o === 'object' ? Object.keys(o) : [])))] as string[];
      setErr(''); setFileName('');
      setGrid(keys, data.map((o: any) => keys.map((k) => (o?.[k] == null ? '' : Array.isArray(o[k]) ? o[k].join(', ') : String(o[k])))));
    } catch (e: any) { setErr(`That is not valid JSON: ${e.message}`); }
  };

  const mapped = useMemo<ImportRow[]>(() => rows.map((r) => {
    const o: any = {};
    map.forEach((k, i) => {
      if (!k || r[i] === undefined || r[i] === '') return;
      if (k === 'extra') { o.extra = { ...(o.extra || {}), [headers[i]]: r[i] }; return; }
      o[k] = o[k] ? `${o[k]} ${r[i]}` : r[i];
    });
    return o;
  }), [rows, map, headers]);
  const hasPhone = map.includes('phone');
  const hasCollege = map.includes('college') || !!collegeId || !!newCollege.trim();
  const noPhone = mapped.filter((r) => !String(r.phone || '').replace(/\D/g, '')).length;

  const run = async () => {
    setBusy(true); setErr('');
    try {
      let cid = collegeId;
      if (!cid && newCollege.trim()) {
        const c: any = await collegeDataApi.saveCollege(null, { name: newCollege.trim() });
        cid = c._id;
      }
      let importId = '';
      let totals: ImportCounts | undefined;
      for (let i = 0; i < mapped.length; i += CHUNK) {
        const r = await collegeDataApi.importChunk({
          importId: importId || undefined, method, source: source.trim(), collegeId: cid || undefined, fileName: fileName || undefined,
          rows: mapped.slice(i, i + CHUNK), firstRow: i + (headerRow || method !== 'paste' ? 2 : 1), done: i + CHUNK >= mapped.length,
        });
        importId = r.importId; totals = r.totals;
        setProgress({ done: Math.min(mapped.length, i + CHUNK), total: mapped.length, totals });
      }
      if (importId) onDone(importId);
    } catch (e) { setErr(cdErr(e)); } finally { setBusy(false); }
  };

  return (
    <div>
      <div className="emp-card">
        <h2>1 · Where is the data?</h2>
        <div className="inc-seg">
          {(['excel', 'paste', 'json'] as Method[]).map((m) => (
            <button key={m} type="button" className={method === m ? 'on' : ''} onClick={() => { setMethod(m); reset(); setPaste(''); }}>
              {m === 'excel' ? '📄 Excel / CSV file' : m === 'paste' ? '📋 Copy & paste' : '{ } JSON'}
            </button>
          ))}
        </div>
        {method === 'excel' && (
          <div className="emp-row">
            <input type="file" accept=".xlsx,.xls,.csv" aria-label="Excel or CSV file" onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); }} />
            {sheets.length > 1 && file && (
              <select className="emp-select cd-auto" onChange={(e) => readFile(file, e.target.value)} aria-label="Sheet">
                {sheets.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
            <span className="emp-muted cd-small">The first row should be the column names. Up to 15 MB / 50,000 rows.</span>
          </div>
        )}
        {method === 'paste' && (
          <>
            <textarea className="emp-textarea cd-paste" rows={8} placeholder={'Copy the rows in Excel or Google Sheets and paste here.\nName\tPhone\tPassout year\nRavi Kumar\t9848012345\t2026'} value={paste} onChange={(e) => setPaste(e.target.value)} />
            <div className="emp-row">
              <label className="inc-check"><input type="checkbox" checked={headerRow} onChange={(e) => setHeaderRow(e.target.checked)} /> The first row is column names</label>
              <button type="button" className="emp-btn sm" disabled={!paste.trim()} onClick={readPaste}>Read rows</button>
            </div>
          </>
        )}
        {method === 'json' && (
          <>
            <textarea className="emp-textarea cd-paste" rows={8} placeholder={'[\n  { "name": "Ravi Kumar", "phone": "9848012345", "passoutYear": 2026, "college": "ABC Engineering College" }\n]'} value={paste} onChange={(e) => setPaste(e.target.value)} />
            <button type="button" className="emp-btn sm" disabled={!paste.trim()} onClick={readJson}>Read JSON</button>
          </>
        )}
      </div>

      {headers.length > 0 && (
        <>
          <div className="emp-card">
            <h2>2 · Match the columns <span className="emp-muted cd-small">{rows.length.toLocaleString('en-IN')} rows</span></h2>
            <div className="emp-table-wrap">
              <table className="emp-table cd-map">
                <thead><tr>{headers.map((h, i) => (
                  <th key={i}>
                    <div className="cd-colname">{h}</div>
                    <select className="emp-select" value={map[i]} aria-label={`Column ${h}`} onChange={(e) => setMap(map.map((m, j) => (j === i ? (e.target.value as FieldKey) : m)))}>
                      {FIELDS.map((f) => <option key={f.k || 'skip'} value={f.k}>{f.label}</option>)}
                    </select>
                  </th>
                ))}</tr></thead>
                <tbody>{rows.slice(0, 8).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={map[j] ? '' : 'cd-skip'}>{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {!hasPhone && <p className="inc-bad">Pick which column is the phone number.</p>}
            {hasPhone && noPhone > 0 && <p className="inc-amber">{noPhone} row(s) have no phone number and will be skipped.</p>}
          </div>

          <div className="emp-card">
            <h2>3 · College and source</h2>
            <div className="emp-grid c2">
              <div className="emp-field">
                <label>College {map.includes('college') ? '(for rows with no College value)' : ''}</label>
                <select className="emp-select" value={collegeId} onChange={(e) => { setCollegeId(e.target.value); setNewCollege(''); }}>
                  <option value="">{map.includes('college') ? 'Use the College column' : 'Pick a college…'}</option>
                  {colleges.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
                {!collegeId && <input className="emp-input cd-mt" placeholder="…or type a new college name" value={newCollege} onChange={(e) => setNewCollege(e.target.value)} />}
              </div>
              <div className="emp-field">
                <label>Got data from *</label>
                <input className="emp-input" placeholder="For example: TPO – ABC College, Job fair Dec 2026, Seminar" value={source} onChange={(e) => setSource(e.target.value)} />
                <span className="emp-muted cd-small">Saved on every contact. It decides how much you can trust the list.</span>
              </div>
            </div>
            <p className="emp-muted cd-small">Numbers already in College Data are not duplicated: empty details are filled in and this source is added to them. Phone numbers are cleaned (spaces, +91, leading 0).</p>
            {err && <p className="inc-bad">{err}</p>}
            {progress && <p className="inc-green">Imported {progress.done.toLocaleString('en-IN')} of {progress.total.toLocaleString('en-IN')}…{progress.totals ? ` ${progress.totals.added} added, ${progress.totals.updated} already there, ${progress.totals.rejected} rejected` : ''}</p>}
            <div className="inc-modal-actions">
              <button type="button" className="emp-btn ghost" onClick={reset} disabled={busy}>Start again</button>
              <button type="button" className="emp-btn good" disabled={busy || !hasPhone || !hasCollege || !source.trim()} onClick={run}>
                {busy ? 'Importing…' : `Import ${rows.length.toLocaleString('en-IN')} rows`}
              </button>
            </div>
          </div>
        </>
      )}
      {!headers.length && err && <p className="inc-bad">{err}</p>}
    </div>
  );
};

export default ImportTab;
