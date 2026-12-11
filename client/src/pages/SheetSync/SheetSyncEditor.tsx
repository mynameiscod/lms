import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sheetSyncApi, syncError, pickSheet, emptyCriteria, Criteria, Column, GoogleStatus, Options, Share, Sync, DriveStatus, MissingInfo } from '../../api/sheetSyncApi';

/**
 * New / edit a Google Sheets Sync — the four steps of the design on one page, with the summary on the
 * right: name it, choose the columns, choose the students, connect the sheet (2026-12-09).
 */
interface Props { options: Options; google: GoogleStatus | null; sync: Sync | null; onCancel: () => void; onSaved: (s: Sync, created: boolean) => void }

const KINDS: { key: Criteria['kind']; label: string; icon: string }[] = [
  { key: 'batch', label: 'By Batch', icon: 'bi-people' },
  { key: 'course', label: 'By Course', icon: 'bi-mortarboard' },
  { key: 'drive', label: 'By Drive', icon: 'bi-briefcase' },
  { key: 'individual', label: 'Individual', icon: 'bi-person' },
];
const STATUSES: { key: DriveStatus; label: string }[] = [
  { key: 'applied', label: 'Applied' }, { key: 'shortlisted', label: 'Shortlisted' }, { key: 'selected', label: 'Selected' },
  { key: 'placed', label: 'Placed' }, { key: 'rejected', label: 'Rejected' },
];
const INTERVALS = [15, 30, 60, 180, 720, 1440];
const intervalLabel = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? 'hour' : m === 1440 ? 'day' : `${m / 60} hours`);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MISSING_LABEL: Record<string, string> = { tenthPercent: '10th %', twelfthPercent: '12th %', graduationPercent: 'graduation %', graduationYear: 'passed out year', branch: 'branch' };
/** "2025, 2026 2027" → [2025, 2026, 2027]. Unfinished ("20") or impossible years are left out, not errors. */
export const parseYears = (text: string): number[] =>
  [...new Set(text.split(/[\s,;/]+/).filter((t) => /^\d{4}$/.test(t)).map(Number).filter((y) => y > 1950 && y < 2100))];

/**
 * Pick several (batches, courses): a tick list with search, Select all / Clear and a count — the old
 * "Add a batch…" dropdown hid that more than one could be chosen (reported 2026-12-09).
 */
const MultiPick: React.FC<{ label: string; noun: string; plural: string; items: { _id: string; name: string; note?: string }[]; value: string[]; onChange: (ids: string[]) => void }> = ({ label, noun, plural, items, value, onChange }) => {
  const [q, setQ] = useState('');
  const shownItems = items.filter((i) => !q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()));
  const allOn = shownItems.length > 0 && shownItems.every((i) => value.includes(i._id));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const id = `ss-pick-${noun}`;
  return (
    <div className="ss-pick">
      <div className="ss-pick-head">
        <label className="ss-label" htmlFor={id}>{label} <small>(tick as many as you need)</small></label>
        <span className="ss-pick-count">{value.length ? `${value.length} ${value.length === 1 ? noun : plural} selected` : `No ${noun} selected`}</span>
      </div>
      {items.length > 6 && (
        <label className="ss-search ss-pick-search"><i className="bi bi-search" aria-hidden="true" /><input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${plural}…`} /></label>
      )}
      <div className="ss-pick-bar">
        {/* With no search, "Clear all" covers the all-ticked case; "these" is for a searched subset. */}
        {(q.trim() || !allOn) && (
          <button type="button" className="ss-link" onClick={() => onChange(allOn ? value.filter((v) => !shownItems.some((i) => i._id === v)) : [...new Set([...value, ...shownItems.map((i) => i._id)])])} disabled={!shownItems.length}>
            {allOn ? 'Clear these' : q.trim() ? 'Select these' : 'Select all'}
          </button>
        )}
        {value.length > 0 && <button type="button" className="ss-link" onClick={() => onChange([])}>Clear all</button>}
      </div>
      <div className="ss-pick-list" role="group" aria-label={label}>
        {shownItems.map((i) => (
          <label key={i._id} className={`ss-check${value.includes(i._id) ? ' on' : ''}`}>
            <input type="checkbox" checked={value.includes(i._id)} onChange={() => toggle(i._id)} /> <span className="ss-pick-name">{i.name}</span>{i.note && <small>{i.note}</small>}
          </label>
        ))}
        {!items.length && <p className="ss-muted">No {plural} yet.</p>}
        {items.length > 0 && !shownItems.length && <p className="ss-muted">No {noun} matches “{q}”.</p>}
      </div>
    </div>
  );
};

/** "Batch: JFS Jan, Placement 1" — used in the summary and the list. */
export function criteriaSummary(c: Criteria, o: Options | null): string {
  const names = (ids: string[], list?: { _id: string; name: string }[]) => ids.map((id) => list?.find((x) => x._id === id)?.name || 'Removed').join(', ');
  let base = '';
  if (c.kind === 'batch') base = `Batch: ${names(c.batchIds, o?.batches) || '—'}`;
  else if (c.kind === 'course') base = `Course: ${names(c.courseIds, o?.courses) || '—'}`;
  else if (c.kind === 'drive') base = `Drive: ${o?.drives.find((d) => d._id === c.driveId)?.name || '—'}${c.driveStatuses.length ? ` (${c.driveStatuses.join(', ')})` : ''}`;
  else base = `${c.userIds.length} student${c.userIds.length === 1 ? '' : 's'} picked`;
  const extra = [
    c.minTenth != null && `10th ≥ ${c.minTenth}%`, c.minTwelfth != null && `12th ≥ ${c.minTwelfth}%`, c.minGraduation != null && `Graduation ≥ ${c.minGraduation}%`,
    c.graduationYears.length && `Passed out ${c.graduationYears.join(', ')}`, c.branches.length && `Branch ${c.branches.join(', ')}`,
  ].filter(Boolean);
  if (extra.length && c.includeMissing) extra.push('incl. empty fields');
  return extra.length ? `${base} · ${extra.join(' · ')}` : base;
}

const SheetSyncEditor: React.FC<Props> = ({ options, google, sync, onCancel, onSaved }) => {
  const editing = !!sync;
  const [name, setName] = useState(sync?.name || '');
  const [columns, setColumns] = useState<Column[]>(sync?.columns || options.defaultColumns);
  const [criteria, setCriteria] = useState<Criteria>(sync ? { ...emptyCriteria(), ...sync.criteria } : emptyCriteria());
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [sheetTitle, setSheetTitle] = useState('');
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [share, setShare] = useState<Share[]>(sync?.share.map(({ email, role }) => ({ email, role })) || []);
  const [role, setRole] = useState<'writer' | 'reader'>('writer');
  const [emailDraft, setEmailDraft] = useState('');
  const [autoSync, setAutoSync] = useState(sync ? sync.autoSync : true);
  const [intervalMinutes, setIntervalMinutes] = useState(sync?.intervalMinutes || 30);
  const [colSearch, setColSearch] = useState('');
  const [showOrder, setShowOrder] = useState(false);
  const [showFilters, setShowFilters] = useState(!!sync && (sync.criteria.minTenth != null || sync.criteria.minTwelfth != null || sync.criteria.minGraduation != null || sync.criteria.graduationYears.length > 0 || sync.criteria.branches.length > 0));
  const [preview, setPreview] = useState<{ count: number; missing?: MissingInfo } | null>(null);
  const [previewErr, setPreviewErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [studentQ, setStudentQ] = useState('');
  const [studentHits, setStudentHits] = useState<{ _id: string; name: string; email: string }[]>([]);
  const [pickedStudents, setPickedStudents] = useState<Record<string, string>>({});

  const [yearsText, setYearsText] = useState((sync?.criteria.graduationYears || []).join(', '));

  const setC = (patch: Partial<Criteria>) => setCriteria((c) => ({ ...c, ...patch }));
  const filtersOn = criteria.minTenth != null || criteria.minTwelfth != null || criteria.minGraduation != null || criteria.graduationYears.length > 0 || criteria.branches.length > 0;
  const missingN = preview?.missing?.students || 0;
  const missingText = Object.entries(preview?.missing?.byField || {}).filter(([, n]) => n).map(([k, n]) => `${MISSING_LABEL[k] || k} (${n})`).join(', ');
  const chosen = new Set(columns.map((c) => c.field));
  // "b.tech", "B Tech %", "phone" all find their column: compared without spaces and dots, labels and other names alike.
  const squash = (t: string) => t.toLowerCase().replace(/[^a-z0-9%]/g, '');
  const shown = options.columns.filter((c) => { const q = squash(colSearch); return !q || [c.label, ...(c.aliases || [])].some((w) => squash(w).includes(q)); });
  const allShownOn = shown.length > 0 && shown.every((c) => chosen.has(c.field));
  const toggleCol = (field: string) => setColumns((cs) => (cs.some((c) => c.field === field) ? cs.filter((c) => c.field !== field) : [...cs, { field, label: options.columns.find((c) => c.field === field)!.label }]));
  const moveCol = (i: number, d: number) => setColumns((cs) => { const j = i + d; if (j < 0 || j >= cs.length) return cs; const n = [...cs]; [n[i], n[j]] = [n[j], n[i]]; return n; });

  const criteriaReady = (criteria.kind === 'batch' && criteria.batchIds.length > 0) || (criteria.kind === 'course' && criteria.courseIds.length > 0)
    || (criteria.kind === 'drive' && !!criteria.driveId) || (criteria.kind === 'individual' && criteria.userIds.length > 0);
  const sheetReady = editing || (mode === 'new' ? true : !!picked);
  const steps = [!!name.trim(), columns.length > 0, criteriaReady, sheetReady];

  // How many students the sheet will have, as the choices change.
  const previewKey = JSON.stringify([criteria, columns.map((c) => c.field)]);
  useEffect(() => {
    if (!criteriaReady) { setPreview(null); setPreviewErr(''); return; }
    const t = setTimeout(() => {
      sheetSyncApi.preview(criteria, columns.length ? columns : options.defaultColumns).then((p) => { setPreview({ count: p.count, missing: p.missing }); setPreviewErr(''); }).catch((e) => setPreviewErr(syncError(e)));
    }, 450);
    return () => clearTimeout(t);
  }, [previewKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Editing an "Individual" sync: the picked students' names.
  useEffect(() => {
    if (!sync || sync.criteria.kind !== 'individual' || !sync.criteria.userIds.length) return;
    sheetSyncApi.students('', sync.criteria.userIds).then((list) => setPickedStudents(Object.fromEntries(list.map((s) => [s._id, s.name])))).catch(() => {});
  }, [sync]);

  // Individual: find students by name or email.
  const searchTimer = useRef<number>();
  useEffect(() => {
    window.clearTimeout(searchTimer.current);
    if (studentQ.trim().length < 2) { setStudentHits([]); return; }
    searchTimer.current = window.setTimeout(() => { sheetSyncApi.students(studentQ).then(setStudentHits).catch(() => setStudentHits([])); }, 300);
  }, [studentQ]);

  const addEmails = (raw: string) => {
    const list = raw.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const bad = list.filter((x) => !EMAIL.test(x));
    setShare((s) => [...s, ...list.filter((x) => EMAIL.test(x) && !s.some((y) => y.email === x)).map((email) => ({ email, role }))]);
    setEmailDraft(bad.join(' '));
  };

  const pick = async () => {
    setErr('');
    try { const p = await pickSheet(); if (p) setPicked(p); } catch (e) { setErr(syncError(e)); }
  };

  const body = () => ({
    name: name.trim(), criteria, columns, share, autoSync, intervalMinutes,
    ...(editing ? {} : { sheet: mode === 'new' ? { mode: 'new', title: sheetTitle.trim() || name.trim() } : { mode: 'existing', spreadsheetId: picked?.id } }),
  });

  const save = async () => {
    setErr('');
    if (!steps.every(Boolean)) { setErr(!name.trim() ? 'Give the sync a name.' : !columns.length ? 'Choose at least one column.' : !criteriaReady ? 'Choose whose details to send.' : 'Pick the Google Sheet to use.'); return; }
    const pending = emailDraft.trim();
    if (pending && EMAIL.test(pending)) { addEmails(pending); setErr('Press Enter to add the email, then save.'); return; }
    setSaving(true);
    try {
      const s = editing ? await sheetSyncApi.update(sync!._id, body()) : await sheetSyncApi.create(body());
      onSaved(s, !editing);
    } catch (e) { setErr(syncError(e)); } finally { setSaving(false); }
  };

  const [downloading, setDownloading] = useState(false);
  const excel = async () => {
    setErr('');
    if (!columns.length) { setErr('Choose at least one column.'); return; }
    if (!criteriaReady) { setErr('Choose whose details to send.'); return; }
    setDownloading(true);
    try { await sheetSyncApi.excel(name.trim() || 'Student details', criteria, columns); } catch (e) { setErr(syncError(e)); } finally { setDownloading(false); }
  };
  /** Without a Google account the page is an Excel export: same choices, a file to send. */
  const excelOnly = !editing && !google?.connected;

  const chips = (ids: string[], list: { _id: string; name: string }[], remove: (id: string) => void) => (
    <div className="ss-chips">
      {ids.map((id) => (
        <span key={id} className="ss-chip">{list.find((x) => x._id === id)?.name || pickedStudents[id] || 'Removed'}
          <button type="button" onClick={() => remove(id)} aria-label={`Remove ${list.find((x) => x._id === id)?.name || 'item'}`}><i className="bi bi-x" aria-hidden="true" /></button>
        </span>
      ))}
    </div>
  );

  const sheetName = editing ? sync!.sheet.title : mode === 'new' ? (sheetTitle.trim() || name.trim() || 'New Google Sheet') : picked?.name || 'Not picked yet';
  const studentsList = useMemo(() => Object.entries(pickedStudents).map(([_id, n]) => ({ _id, name: n })), [pickedStudents]);

  return (
    <div className="ss-page ss-editor">
      <header className="ss-head">
        <div className="ss-head-l">
          <button type="button" className="ss-back" onClick={onCancel} aria-label="Back to syncs"><i className="bi bi-arrow-left" aria-hidden="true" /></button>
          <div>
            <h1>{editing ? `Edit “${sync!.name}”` : excelOnly ? 'Students’ details for a drive' : 'Connect students to Google Sheets'}</h1>
            <p>{excelOnly ? 'Choose the details and the students, and download them as one Excel file.' : 'Choose the details and the students, and keep a Google Sheet of them up to date.'}</p>
          </div>
        </div>
      </header>

      <ol className="ss-steps" aria-label="Steps">
        {[excelOnly ? 'Name the sheet' : 'Name the sync', 'Choose Columns', 'Set Criteria', excelOnly ? 'Download Excel' : 'Connect to Google Sheets'].map((t, i) => (
          <li key={t} className={steps[i] ? 'done' : steps.slice(0, i).every(Boolean) ? 'now' : ''}>
            <span className="ss-step-n">{steps[i] ? <i className="bi bi-check-lg" aria-hidden="true" /> : i + 1}</span><span className="ss-step-t">{t}</span>
          </li>
        ))}
      </ol>

      <div className="ss-layout">
        <div className="ss-main">
          <section className="ss-card ss-sec">
            <div className="ss-sec-head"><span className="ss-sec-icon" aria-hidden="true"><i className="bi bi-file-earmark-text" /></span><div><h2>{excelOnly ? 'Name the sheet' : 'Name the sync'}</h2><p>For example the company and the drive, so the team knows which sheet is which.</p></div></div>
            <input className="ss-input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Infosys drive — Dec 2026" aria-label="Sync name" />
            <p className="ss-hint"><i className="bi bi-info-circle" aria-hidden="true" /> Data comes from the students' profiles (and their drive status for "By Drive").</p>
          </section>

          <div className="ss-grid">
            <section className="ss-card ss-sec">
              <div className="ss-sec-head"><span className="ss-sec-icon" aria-hidden="true"><i className="bi bi-table" /></span><div><h2>Choose Columns</h2><p>The fields the company asked for, as columns in the sheet.</p></div></div>
              <div className="ss-colbar">
                <label className="ss-search"><i className="bi bi-search" aria-hidden="true" /><input value={colSearch} onChange={(e) => setColSearch(e.target.value)} placeholder="Search fields…" aria-label="Search fields" /></label>
                <label className="ss-check ss-selall"><input type="checkbox" checked={allShownOn} onChange={() => setColumns((cs) => (allShownOn ? cs.filter((c) => !shown.some((s) => s.field === c.field)) : [...cs, ...shown.filter((s) => !cs.some((c) => c.field === s.field)).map(({ field, label }) => ({ field, label }))]))} /> Select all</label>
              </div>
              <div className="ss-collist" role="group" aria-label="Columns">
                {shown.map((c) => (
                  <label key={c.field} className="ss-check"><input type="checkbox" checked={chosen.has(c.field)} onChange={() => toggleCol(c.field)} /> {c.label}<small>{c.group}</small></label>
                ))}
                {!shown.length && <p className="ss-muted">No field matches “{colSearch}”.</p>}
              </div>
              <button type="button" className="ss-link" onClick={() => setShowOrder((v) => !v)} disabled={!columns.length}>
                <i className={`bi ${showOrder ? 'bi-chevron-up' : 'bi-chevron-down'}`} aria-hidden="true" /> Rename or reorder the {columns.length} column{columns.length === 1 ? '' : 's'}
              </button>
              {showOrder && (
                <ol className="ss-order">
                  {columns.map((c, i) => (
                    <li key={c.field}>
                      <span className="ss-order-n">{String.fromCharCode(65 + (i % 26))}</span>
                      <input className="ss-input sm" value={c.label} maxLength={80} onChange={(e) => setColumns((cs) => cs.map((x) => (x.field === c.field ? { ...x, label: e.target.value } : x)))} aria-label={`Column name for ${options.columns.find((o) => o.field === c.field)?.label}`} />
                      <button type="button" className="ss-icon" onClick={() => moveCol(i, -1)} disabled={i === 0} aria-label="Move up"><i className="bi bi-arrow-up" /></button>
                      <button type="button" className="ss-icon" onClick={() => moveCol(i, 1)} disabled={i === columns.length - 1} aria-label="Move down"><i className="bi bi-arrow-down" /></button>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <div className="ss-stack">
              <section className="ss-card ss-sec">
                <div className="ss-sec-head"><span className="ss-sec-icon" aria-hidden="true"><i className="bi bi-funnel" /></span><div><h2>Set Criteria</h2><p>Whose details go in the sheet.</p></div></div>
                <div className="ss-tabs" role="radiogroup" aria-label="Whose details">
                  {KINDS.map((k) => (
                    <button key={k.key} type="button" role="radio" aria-checked={criteria.kind === k.key} className={criteria.kind === k.key ? 'on' : ''} onClick={() => setC({ kind: k.key })}>
                      <i className={`bi ${k.icon}`} aria-hidden="true" /> {k.label}
                    </button>
                  ))}
                </div>

                {criteria.kind === 'batch' && (
                  <MultiPick label="Select batches" noun="batch" plural="batches"
                    items={options.batches.map((b) => ({ _id: b._id, name: b.name, note: [b.placement ? 'Placement batch' : '', b.active ? '' : 'Finished'].filter(Boolean).join(' · ') }))}
                    value={criteria.batchIds} onChange={(ids) => setC({ batchIds: ids })} />
                )}
                {criteria.kind === 'course' && (
                  <MultiPick label="Select courses" noun="course" plural="courses"
                    items={options.courses.map((c) => ({ _id: c._id, name: c.name }))}
                    value={criteria.courseIds} onChange={(ids) => setC({ courseIds: ids })} />
                )}
                {criteria.kind === 'drive' && (
                  <>
                    <label className="ss-label" htmlFor="ss-drive">Placement drive</label>
                    <select id="ss-drive" className="ss-input" value={criteria.driveId || ''} onChange={(e) => setC({ driveId: e.target.value || null })}>
                      <option value="">Choose a drive…</option>
                      {options.drives.map((d) => <option key={d._id} value={d._id}>{d.name}{d.date ? ` · ${new Date(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''} · {d.applicants} applied</option>)}
                    </select>
                    <span className="ss-label">Only these applicants <small>(none ticked = all)</small></span>
                    <div className="ss-statuses">
                      {STATUSES.map((s) => (
                        <label key={s.key} className={`ss-status${criteria.driveStatuses.includes(s.key) ? ' on' : ''}`}>
                          <input type="checkbox" checked={criteria.driveStatuses.includes(s.key)} onChange={() => setC({ driveStatuses: criteria.driveStatuses.includes(s.key) ? criteria.driveStatuses.filter((x) => x !== s.key) : [...criteria.driveStatuses, s.key] })} /> {s.label}
                        </label>
                      ))}
                    </div>
                  </>
                )}
                {criteria.kind === 'individual' && (
                  <>
                    <label className="ss-label" htmlFor="ss-stu">Find students</label>
                    <div className="ss-typeahead">
                      <input id="ss-stu" className="ss-input" value={studentQ} onChange={(e) => setStudentQ(e.target.value)} placeholder="Type a name or email…" autoComplete="off" />
                      {!!studentHits.length && (
                        <ul className="ss-hits" role="listbox">
                          {studentHits.filter((s) => !criteria.userIds.includes(s._id)).map((s) => (
                            <li key={s._id}><button type="button" onClick={() => { setPickedStudents((p) => ({ ...p, [s._id]: s.name })); setC({ userIds: [...criteria.userIds, s._id] }); setStudentQ(''); setStudentHits([]); }}><b>{s.name}</b><small>{s.email}</small></button></li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {chips(criteria.userIds, studentsList, (id) => setC({ userIds: criteria.userIds.filter((x) => x !== id) }))}
                  </>
                )}

                <button type="button" className="ss-link" onClick={() => setShowFilters((v) => !v)}><i className={`bi ${showFilters ? 'bi-chevron-up' : 'bi-chevron-down'}`} aria-hidden="true" /> More filters (marks, passed out year, branch)</button>
                {showFilters && (
                  <div className="ss-filters">
                    {([['minTenth', '10th % at least'], ['minTwelfth', '12th % at least'], ['minGraduation', 'Graduation % at least']] as const).map(([k, label]) => (
                      <label key={k} className="ss-filter"><span>{label}</span>
                        <input className="ss-input sm" type="number" min={0} max={100} value={criteria[k] ?? ''} onChange={(e) => setC({ [k]: e.target.value === '' ? null : Number(e.target.value) } as any)} placeholder="Any" />
                      </label>
                    ))}
                    <label className="ss-filter"><span>Passed out (years)</span>
                      {/* The box keeps what was typed ("20", "2025, 20…"); only whole years reach the filter. Parsing the
                          box itself on every key threw away the first digits, so nothing could be typed. */}
                      <input className="ss-input sm" inputMode="numeric" value={yearsText}
                        onChange={(e) => { setYearsText(e.target.value); setC({ graduationYears: parseYears(e.target.value) }); }}
                        onBlur={() => setYearsText(criteria.graduationYears.join(', '))} placeholder="2025, 2026" />
                    </label>
                    <label className="ss-filter wide"><span>Branch contains</span>
                      <input className="ss-input sm" value={criteria.branches.join(', ')} onChange={(e) => setC({ branches: e.target.value.split(',').map((b) => b.trimStart()) })} onBlur={() => setC({ branches: criteria.branches.map((b) => b.trim()).filter(Boolean) })} placeholder="CSE, IT, ECE" />
                    </label>
                  </div>
                )}
                {/* Students who never filled a filtered field: left out by default, counted, and one switch to keep them. */}
                {filtersOn && (
                  <div className={`ss-missing${missingN ? ' has' : ''}`}>
                    <p>
                      <i className={`bi ${missingN ? 'bi-exclamation-circle' : 'bi-check-circle'}`} aria-hidden="true" />
                      <span>{!preview ? 'Checking for empty profile fields…'
                        : !missingN ? 'Every matching student has these fields filled in.'
                          : <><b>{missingN} student{missingN === 1 ? '' : 's'}</b> {criteria.includeMissing ? 'included even though' : 'left out because'} {missingN === 1 ? 'their profile has' : 'their profiles have'} an empty field: {missingText}.</>}</span>
                    </p>
                    <label className="ss-switch"><input type="checkbox" checked={!!criteria.includeMissing} onChange={(e) => setC({ includeMissing: e.target.checked })} /><span className="ss-switch-ui" aria-hidden="true" /> Include students with empty fields</label>
                  </div>
                )}
              </section>

              {excelOnly && (
                <section className="ss-card ss-sec">
                  <div className="ss-sec-head"><span className="ss-sec-icon green" aria-hidden="true"><i className="bi bi-file-earmark-excel" /></span><div><h2>Download as Excel</h2><p>One file with a row per student and your columns, ready to send to the placement officer or the company.</p></div></div>
                  <p className="ss-hint"><i className="bi bi-info-circle" aria-hidden="true" /> Google isn't connected, so this makes a file. To keep a Google Sheet updated automatically instead, connect Google on the Google Sheets Sync page.</p>
                </section>
              )}
              {!excelOnly && <section className="ss-card ss-sec">
                <div className="ss-sec-head"><span className="ss-sec-icon green" aria-hidden="true"><i className="bi bi-file-earmark-spreadsheet" /></span><div><h2>Connect to Google Sheets</h2><p>Link a Google Sheet, set access, and start syncing.</p></div></div>
                {editing ? (
                  <div className="ss-sheetbox"><i className="bi bi-file-earmark-spreadsheet" aria-hidden="true" /><span>{sync!.sheet.title || 'Google Sheet'}</span>{sync!.sheet.url && <a href={sync!.sheet.url} target="_blank" rel="noopener noreferrer" aria-label="Open the sheet"><i className="bi bi-box-arrow-up-right" /></a>}</div>
                ) : (
                  <>
                    <div className="ss-radios" role="radiogroup" aria-label="Which sheet">
                      <label><input type="radio" checked={mode === 'new'} onChange={() => setMode('new')} /> Create a new Google Sheet</label>
                      <label className={google?.pickerReady ? '' : 'off'} title={google?.pickerReady ? '' : 'Not set up on this server yet'}><input type="radio" checked={mode === 'existing'} disabled={!google?.pickerReady} onChange={() => setMode('existing')} /> Use an existing Google Sheet</label>
                    </div>
                    {mode === 'new' ? (
                      <>
                        <label className="ss-label" htmlFor="ss-title">Sheet name</label>
                        <input id="ss-title" className="ss-input" value={sheetTitle} maxLength={120} onChange={(e) => setSheetTitle(e.target.value)} placeholder={name.trim() || 'Student details'} />
                      </>
                    ) : (
                      <>
                        <span className="ss-label">Google Sheet</span>
                        <button type="button" className="ss-sheetbox pick" onClick={pick}>
                          <i className="bi bi-file-earmark-spreadsheet" aria-hidden="true" /><span>{picked ? picked.name : 'Choose from Google Drive…'}</span><i className="bi bi-folder2-open" aria-hidden="true" />
                        </button>
                        <p className="ss-hint">The LMS writes to its own tab, “LMS data”. Your other tabs are left alone.</p>
                      </>
                    )}
                  </>
                )}

                <span className="ss-label">Share access <small>(they get an email from Google)</small></span>
                <div className="ss-share">
                  <div className="ss-emails" onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
                    {share.map((s) => (
                      <span key={s.email} className={`ss-chip ${s.error ? 'bad' : ''}`} title={s.error || ''}>
                        {s.email}
                        <button type="button" className="ss-role" onClick={() => setShare((list) => list.map((x) => (x.email === s.email ? { ...x, role: x.role === 'writer' ? 'reader' : 'writer' } : x)))} title="Change access">{s.role === 'writer' ? 'Editor' : 'Viewer'}</button>
                        <button type="button" onClick={() => setShare((list) => list.filter((x) => x.email !== s.email))} aria-label={`Remove ${s.email}`}><i className="bi bi-x" aria-hidden="true" /></button>
                      </span>
                    ))}
                    <input value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} placeholder={share.length ? 'Add more…' : 'Add email addresses…'} aria-label="Add email addresses"
                      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ',' || e.key === ' ') && emailDraft.trim()) { e.preventDefault(); addEmails(emailDraft); } if (e.key === 'Backspace' && !emailDraft && share.length) setShare((l) => l.slice(0, -1)); }}
                      onBlur={() => emailDraft.trim() && addEmails(emailDraft)} />
                  </div>
                  <select className="ss-input ss-rolesel" value={role} onChange={(e) => setRole(e.target.value as any)} aria-label="Access for new emails">
                    <option value="writer">Editor</option><option value="reader">Viewer</option>
                  </select>
                </div>
                {emailDraft.trim() && !EMAIL.test(emailDraft.trim()) && <p className="ss-hint bad">“{emailDraft.trim()}” is not an email address.</p>}

                <div className="ss-auto">
                  <label className="ss-switch"><input type="checkbox" checked={autoSync} onChange={(e) => setAutoSync(e.target.checked)} /><span className="ss-switch-ui" aria-hidden="true" /> Auto sync (keep the sheet updated)</label>
                  {autoSync && (
                    <label className="ss-every">every
                      <select className="ss-input sm" value={intervalMinutes} onChange={(e) => setIntervalMinutes(Number(e.target.value))} aria-label="How often">
                        {INTERVALS.map((m) => <option key={m} value={m}>{intervalLabel(m)}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              </section>}
            </div>
          </div>
        </div>

        <aside className="ss-side">
          <section className="ss-card ss-summary">
            <h2><i className="bi bi-lightning-charge" aria-hidden="true" /> {excelOnly ? 'Summary' : 'Sync Summary'}</h2>
            <dl>
              <div><dt><i className="bi bi-file-earmark-text" aria-hidden="true" /> Name</dt><dd>{name.trim() || '—'}</dd></div>
              <div><dt><i className="bi bi-table" aria-hidden="true" /> Columns ({columns.length})</dt><dd>{columns.map((c) => c.label).join(', ') || '—'}</dd></div>
              <div><dt><i className="bi bi-people" aria-hidden="true" /> Criteria</dt><dd>{criteriaReady ? criteriaSummary(criteria, options) : '—'}</dd></div>
              <div><dt><i className="bi bi-person-lines-fill" aria-hidden="true" /> Students</dt><dd>{previewErr ? <span className="ss-bad">{previewErr}</span> : preview ? <b>{preview.count}</b> : criteriaReady ? 'Counting…' : '—'}</dd></div>
              {excelOnly ? <div><dt><i className="bi bi-file-earmark-excel" aria-hidden="true" /> Output</dt><dd>Excel file ({(name.trim() || 'Student details').replace(/[^A-Za-z0-9 _-]+/g, '').trim() || 'Student details'}.xlsx)</dd></div> : <>
              <div><dt><i className="bi bi-file-earmark-spreadsheet" aria-hidden="true" /> Google Sheet</dt><dd>{sheetName}</dd></div>
              <div><dt><i className="bi bi-person-check" aria-hidden="true" /> Access</dt><dd>{share.length ? `${share.length} email${share.length === 1 ? '' : 's'} (${share.filter((s) => s.role === 'writer').length} editor, ${share.filter((s) => s.role === 'reader').length} viewer)` : 'Only the connected Google account'}</dd></div>
              <div><dt><i className="bi bi-arrow-repeat" aria-hidden="true" /> Sync mode</dt><dd>{autoSync ? `Auto sync: every ${intervalLabel(intervalMinutes)}` : 'Manual (Sync now)'}</dd></div></>}
            </dl>
          </section>
          {err && <div className="ss-note bad" role="alert"><i className="bi bi-exclamation-triangle" aria-hidden="true" /><span>{err}</span></div>}
          {excelOnly ? (
            <button type="button" className="ss-btn primary big" onClick={excel} disabled={downloading}>
              {downloading ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Preparing…</> : <><i className="bi bi-download" aria-hidden="true" /> Download Excel{preview ? ` (${preview.count} students)` : ''}</>}
            </button>
          ) : (
            <button type="button" className="ss-btn primary big" onClick={save} disabled={saving}>
              {saving ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> {editing ? 'Saving…' : 'Creating the sheet…'}</> : <><i className="bi bi-link-45deg" aria-hidden="true" /> {editing ? 'Save changes' : 'Create Sync'}</>}
            </button>
          )}
          <button type="button" className="ss-btn big" onClick={onCancel} disabled={saving}>Cancel</button>
          {!excelOnly && <button type="button" className="ss-link center" onClick={excel} disabled={downloading}><i className="bi bi-download" aria-hidden="true" /> {downloading ? 'Preparing…' : 'Download as Excel instead'}</button>}
          <p className="ss-hint small"><i className="bi bi-shield-lock" aria-hidden="true" /> Anyone with the sheet can see these students' details. Resumes are copied to a &quot;Student Resumes&quot; folder in the connected Google Drive and open for anyone who has the link. Share only with people who need them.</p>
        </aside>
      </div>
    </div>
  );
};

export default SheetSyncEditor;
