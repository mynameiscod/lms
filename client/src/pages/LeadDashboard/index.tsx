import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { telHref, waNumber, displayPhone, phoneNeedsCheck } from '../../utils/phone';
import CopyPhone from '../../components/leads/CopyPhone';
import { useNavigate } from 'react-router-dom';
import { leadApi, leadPipelineApi, leadReportApi, leadStageApi } from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { Modal } from '../../components/common';
import LeadAssigneePicker from '../../components/LeadAssigneePicker';
import StageChangeDialog from '../../components/leads/StageChangeDialog';
import BulkReassignDialog from '../../components/leads/BulkReassignDialog';
import FunnelChart, { FUNNEL_RAMP } from './FunnelChart';
import TrendChart, { SERIES } from './TrendChart';
import LeadKanbanPage from '../LeadKanban';
import ActionMenu from '../../components/common/ActionMenu';
import SendResourcesDialog from '../../components/leads/SendResourcesDialog';
import UpdatedAgo from '../../components/leads/UpdatedAgo';
import { useRefreshOnReturn } from '../../hooks/useRefreshOnReturn';
import CoursePicker from '../../components/leads/CoursePicker';
import { coursesLatestFirst, courseAskTitle, otherCourses } from '../../utils/leadCourses';
import './LeadDashboard.css';

/**
 * Lead Dashboard — pipeline, conversions and the working list on one page.
 * Data: GET /lead-reports/dashboard (tiles, funnel, trend, follow-up tasks, tab counts) and
 * GET /leads (the table). Period numbers follow the date range; follow-up numbers are "now"
 * (see server/src/services/leadDashboardService.ts).
 */

type RangeKey = 'today' | 'yesterday' | 'this_month' | 'last_month' | '7' | '30' | '90' | 'all' | 'custom';
type Tab = 'all' | 'mine' | 'dueToday' | 'overdue' | 'nurture' | 'lost';
const TAB_KEYS: Tab[] = ['all', 'mine', 'dueToday', 'overdue', 'nurture', 'lost'];
/**
 * What the dates mean. 'activity' (default): each step counted on the day it happened — an old
 * lead that reserves a seat today is today's seat reservation. 'created': leads that came in during
 * the dates, and how far they got (for judging sources and campaigns).
 */
type CountBy = 'activity' | 'created';
/** Funnel steps the list can filter as "reached" (server: config/leadDateBasis.ts). */
/**
 * "Re-enquired today · was Lost 160d": an older lead that enquired again in the dates shown (with no
 * start date: one nobody has worked since). The lead itself is the same one, with its whole history.
 */
function reEnquiredPill(l: any, from?: string): { text: string; title: string } | null {
  const at = l.lastReEnquiryAt ? new Date(l.lastReEnquiryAt) : null;
  if (!at) return null;
  const start = from ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00+05:30` : from) : null;
  if (start ? at < start || new Date(l.createdAt) >= start : !l.reEnquiryUnseen) return null;
  const today = new Date().toDateString() === at.toDateString();
  const last: any = (l.reEnquiries || []).slice(-1)[0];
  const lost = last?.wasLost ? ` · was Lost${typeof last.lostDays === 'number' ? ` ${last.lostDays}d` : ''}` : '';
  const first = new Date(l.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return {
    text: `Re-enquired ${today ? 'today' : at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${lost}`,
    title: `First enquired ${first}. Enquired again ${at.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${l.reEnquiryCount > 1 ? ` (${l.reEnquiryCount} times in all)` : ''}.`,
  };
}

/** Where a returning lead came back from, when no campaign is known. */
const COMEBACK_CHANNEL: Record<string, string> = {
  meta_form: 'Meta form', website: 'Website', landing_page: 'Landing page', enquiry_form: 'Enquiry form',
  google_ads: 'Google Ads', chatgpt_ads: 'ChatGPT Ads', whatsapp: 'WhatsApp', assessment: 'Skill assessment',
};
const REACHED_STEPS: [string, string][] = [['connected', 'Connected'], ['qualified', 'Qualified'], ['demoAttended', 'Demo Attended'], ['seatReserved', 'Seat Reserved'], ['enrolled', 'Enrolled']];
const STEP_KEYS = REACHED_STEPS.map(([k]) => k);
const DATE_FIELDS: [string, string][] = [['created', 'Lead created (new only)'], ['enquired', 'Came in or re-enquired'], ['seatReserved', 'Seat reserved on'], ['enrolled', 'Enrolled on'], ['qualified', 'Qualified on'],
  ['connected', 'Connected on'], ['demoAttended', 'Demo attended on'], ['lastContact', 'Last contact']];
const RANGE_LABEL: Record<RangeKey, string> = {
  today: 'Today', yesterday: 'Yesterday', this_month: 'This month', last_month: 'Last month', '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days', all: 'All time', custom: 'Custom',
};
const SOURCE_LABEL: Record<string, string> = {
  meta_form: 'Meta Ads', meta_ads: 'Meta Ads', facebook: 'Facebook', instagram: 'Instagram', google_ads: 'Google Ads', chatgpt_ads: 'ChatGPT Ads', website: 'Website',
  whatsapp: 'WhatsApp', walkin: 'Walk-in', apply_page: 'Apply page', referral: 'Referral', phone: 'Phone', google_sheet: 'Google Sheet', linkedin: 'LinkedIn', youtube: 'YouTube', assessment: 'Assessment', other: 'Other',
};
const SOURCE_ICON: Record<string, string> = {
  meta_form: 'bi-meta', meta_ads: 'bi-meta', facebook: 'bi-facebook', instagram: 'bi-instagram', google_ads: 'bi-google', chatgpt_ads: 'bi-stars', website: 'bi-globe',
  whatsapp: 'bi-whatsapp', walkin: 'bi-door-open', apply_page: 'bi-window', referral: 'bi-people', phone: 'bi-telephone', google_sheet: 'bi-table', linkedin: 'bi-linkedin', youtube: 'bi-youtube', assessment: 'bi-clipboard-check',
};

const istIso = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
function rangeDates(key: RangeKey, custom: { from: string; to: string }): { from?: string; to?: string } {
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear(); const m = ist.getUTCMonth();
  const iso = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd)).toISOString().slice(0, 10);
  switch (key) {
    case 'today': return { from: istIso(now), to: istIso(now) };
    case 'yesterday': { const d = istIso(new Date(now.getTime() - 86_400_000)); return { from: d, to: d }; }
    case 'this_month': return { from: iso(y, m, 1), to: istIso(now) };
    case 'last_month': return { from: iso(y, m - 1, 1), to: iso(y, m, 0) };
    case '7': case '30': case '90': return { from: istIso(new Date(now.getTime() - (Number(key) - 1) * 86_400_000)), to: istIso(now) };
    case 'custom': return { from: custom.from || undefined, to: custom.to || undefined };
    default: return {};
  }
}
const prettyRange = (r: { from?: string; to?: string }) => {
  const f = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  if (!r.from && !r.to) return 'All time';
  return `${r.from ? f(r.from) : '…'} – ${r.to ? f(r.to) : 'today'}`;
};
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const sameDay = (a: Date, b: Date) => istIso(a) === istIso(b);
/** "12 min", "3 h 5 min", "2 days". */
const spanText = (m: number) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${Math.floor(m / 1440)} day${Math.floor(m / 1440) === 1 ? '' : 's'}`);

/**
 * A second, synced horizontal scrollbar above the leads table (2026-12-31). The table fits most screens;
 * on a narrow window it still scrolls sideways, and its own scrollbar is far down at the bottom of
 * the list. This one sits at the top and only shows while the table is wider than its box.
 */
const TopScrollbar: React.FC<{ target: React.RefObject<HTMLDivElement> }> = ({ target }) => {
  const bar = useRef<HTMLDivElement>(null);
  const [w, setW] = useState({ inner: 0, outer: 0 });
  useEffect(() => {
    const el = target.current;
    if (!el) return undefined;
    const measure = () => setW({ inner: el.scrollWidth, outer: el.clientWidth });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    const fromTable = () => { if (bar.current && bar.current.scrollLeft !== el.scrollLeft) bar.current.scrollLeft = el.scrollLeft; };
    el.addEventListener('scroll', fromTable, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', fromTable); };
  }, [target]);
  if (w.inner <= w.outer + 1) return null;
  return (
    <div className="ldb-topscroll" ref={bar} aria-hidden="true"
      onScroll={(e) => { const el = target.current; if (el && el.scrollLeft !== e.currentTarget.scrollLeft) el.scrollLeft = e.currentTarget.scrollLeft; }}>
      <div style={{ width: w.inner, height: 1 }} />
    </div>
  );
};

/** The current owner's time to first call, under Last contact: from when they got the lead. */
const FirstCallLine: React.FC<{ fc: any }> = ({ fc }) => {
  if (!fc) return null;
  const assigned = fc.assignedAt ? new Date(fc.assignedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  if (fc.minutes != null) {
    return <span className={`ldb-fc ${fc.level}`} title={`Assigned ${assigned}; first call by the current owner ${new Date(fc.calledAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} (office hours counted)`}>
      <i className="bi bi-telephone-outbound" aria-hidden="true" /> Called {spanText(fc.minutes)} after assigned
    </span>;
  }
  if (fc.clockStartsAt) {
    return <span className="ldb-fc ok" title={`Assigned ${assigned}, after office hours`}><i className="bi bi-clock" aria-hidden="true" /> Not called · clock starts {new Date(fc.clockStartsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>;
  }
  return <span className={`ldb-fc ${fc.level}`} title={`Assigned ${assigned}; the current owner has not called yet`}>
    <i className="bi bi-hourglass-split" aria-hidden="true" /> Not called · assigned {spanText(fc.waitingMin || 0)} ago
  </span>;
};

const when = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso); const now = new Date();
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (sameDay(d, now)) return `Today, ${time}`;
  if (sameDay(d, new Date(now.getTime() + 86_400_000))) return `Tomorrow, ${time}`;
  if (sameDay(d, new Date(now.getTime() - 86_400_000))) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`;
};
const ageDays = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
const fmtN = (n?: number | null) => (n === null || n === undefined ? '—' : n.toLocaleString('en-IN'));

// Filters survive opening a lead and coming back (kept for this browser tab only).
const SAVED_KEY = 'leadDashboard.state.v1';
const loadSaved = (): any => { try { return JSON.parse(sessionStorage.getItem(SAVED_KEY) || '{}') || {}; } catch { return {}; } };

const LeadDashboard: React.FC = () => {
  const saved = useMemo(loadSaved, []);
  const navigate = useNavigate();
  const { user } = useAuth();
  const myId = (user as any)?._id || (user as any)?.id || '';
  const [reassignOpen, setReassignOpen] = useState(false);
  const canBulk = !!user && (['SUPER_ADMIN', 'TENANT_ADMIN'].includes(user.role) || ((user as any).permissions || []).some((p: string) => ['manage_leads', 'assign_leads'].includes(p)));

  const [rangeKey, setRangeKey] = useState<RangeKey>(saved.rangeKey && saved.rangeKey in RANGE_LABEL ? saved.rangeKey : 'this_month');
  const [custom, setCustom] = useState<{ from: string; to: string }>(saved.custom || { from: '', to: '' });
  const [rangeOpen, setRangeOpen] = useState(false);
  const range = useMemo(() => rangeDates(rangeKey, custom), [rangeKey, custom]);

  const [dash, setDash] = useState<any>(null);
  const [dashError, setDashError] = useState('');
  const [tab, setTab] = useState<Tab>(saved.tab || 'all');
  // Leads created is the default (2026-12-24): "Today" = the leads that came in today. The choice is
  // saved under a new name so an old saved "activity" from before the change does not stick.
  const [countBy, setCountBy] = useState<CountBy>(saved.countByV2 === 'activity' ? 'activity' : 'created');
  const [filters, setFilters] = useState({ stageId: '', subStageId: '', course: '', source: '', campaign: '', assignedTo: '', teamManager: '', gender: '', reached: '', dateField: '', ...(saved.filters || {}) });
  const [searchInput, setSearchInput] = useState<string>(saved.search || '');
  const [search, setSearch] = useState<string>(saved.search || '');
  const [page, setPage] = useState<number>(saved.page || 1);
  const [leads, setLeads] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingLeads, setLoadingLeads] = useState(true);
  const tableWrap = useRef<HTMLDivElement>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [stages, setStages] = useState<any[]>([]);
  // Sub-stages per stage id, for the second-level filter (shown once a stage is picked).
  const [subStagesByStage, setSubStagesByStage] = useState<Record<string, { _id: string; name: string }[]>>({});
  const [staff, setStaff] = useState<any[]>([]);
  const [sendFor, setSendFor] = useState<string | null>(null);
  const [managers, setManagers] = useState<{ _id: string; name: string; team: string }[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [stageDialog, setStageDialog] = useState<{ leadIds: string[]; currentStageId?: string; currentSubStageId?: string | null } | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  // Leads the Assign dialog acts on: one lead from its row menu, or null = the selected rows.
  const [assignIds, setAssignIds] = useState<string[] | null>(null);
  const [assignTo, setAssignTo] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({ name: '', phone: '', email: '', course: '', source: 'walkin' });
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  // Everything the old "All Leads (list)" page offered, now here (single leads screen).
  const [extra, setExtra] = useState<{ priority: string; adId: string; reEnquiry: boolean }>({ priority: '', adId: '', reEnquiry: false, ...(saved.extra || {}) });
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(saved.sort || null);
  const [pageSize, setPageSize] = useState<number>(saved.pageSize || 25);
  const [view, setView] = useState<'table' | 'board'>(saved.view === 'board' ? 'board' : 'table');
  const [ads, setAds] = useState<{ adId: string; adName?: string; campaignName?: string; adSetName?: string; leads: number }[]>([]);
  const [views, setViews] = useState<{ _id: string; name: string; filters: Record<string, string>; shared: boolean; mine: boolean }[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [waOpen, setWaOpen] = useState(false);
  const [waMsg, setWaMsg] = useState('');
  const [myActivity, setMyActivity] = useState<any>(null);
  const perms: string[] = (user as any)?.permissions || [];
  const isAdmin = !!user && ['SUPER_ADMIN', 'TENANT_ADMIN'].includes(user.role);
  const canDelete = isAdmin || perms.some(p => ['delete_leads', 'manage_leads'].includes(p));
  const canImport = isAdmin || perms.some(p => ['export_leads', 'manage_leads'].includes(p));
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  const notify = (type: 'success' | 'danger', text: string) => { setToast({ type, text }); window.setTimeout(() => setToast(null), 3500); };

  // Ctrl/⌘+K focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Only a changed search goes back to page 1 (so a restored page survives the first run).
  useEffect(() => {
    const t = window.setTimeout(() => { const q = searchInput.trim(); setSearch(prev => { if (prev !== q) setPage(1); return q; }); }, 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);
  // Remember the filters so opening a lead and pressing Back brings them back.
  useEffect(() => {
    try { sessionStorage.setItem(SAVED_KEY, JSON.stringify({ rangeKey, custom, tab, filters, extra, search: searchInput, sort, page, pageSize, view, countByV2: countBy })); } catch { /* storage unavailable */ }
  }, [rangeKey, custom, tab, filters, extra, searchInput, sort, page, pageSize, view, countBy]);
  useEffect(() => { const close = () => setMenuFor(null); window.addEventListener('click', close); return () => window.removeEventListener('click', close); }, []);

  useEffect(() => {
    leadStageApi.getStages().then((r: any) => setStages(r.data || [])).catch(() => {});
    leadPipelineApi.get().then((r: any) => {
      const map: Record<string, { _id: string; name: string }[]> = {};
      (r?.data?.stages || []).forEach((s: any) => { map[String(s._id)] = (s.subStages || []).filter((x: any) => x.isActive !== false); });
      setSubStagesByStage(map);
    }).catch(() => {});
    leadApi.getCounsellors({ withSystem: true }).then((r: any) => setStaff(r.data || [])).catch(() => {});
    leadApi.getTeamManagers().then((r: any) => setManagers(r.data || [])).catch(() => {});
    leadApi.getSources().then((r: any) => setSources((r.data || []).map((s: any) => (typeof s === 'string' ? s : s._id || s.source)).filter(Boolean))).catch(() => {});
    leadApi.getAds().then((r: any) => setAds(r?.data || [])).catch(() => {});
    // A counsellor's own numbers for today (admins see the team on Team Activity).
    if (!isAdmin) leadApi.getMyPerformance().then((r: any) => setMyActivity(r?.data || null)).catch(() => {});
  }, [isAdmin]);

  const loadViews = useCallback(() => { leadApi.getSavedViews().then((r: any) => setViews(r.data || [])).catch(() => setViews([])); }, []);
  useEffect(() => { loadViews(); }, [loadViews]);

  // The filter row without dates or tab: the charts (trend, previous period, upcoming) follow it too.
  const rowFilters = useMemo(() => ({
    search: search || undefined, stageId: filters.stageId || undefined, subStageId: (filters.stageId && filters.subStageId) || undefined, course: filters.course || undefined,
    source: filters.source || undefined, campaign: filters.campaign || undefined, assignedTo: filters.assignedTo || undefined, teamManager: filters.teamManager || undefined,
    gender: filters.gender || undefined, priority: extra.priority || undefined, adId: extra.adId || undefined, reEnquiry: extra.reEnquiry || undefined, reached: filters.reached || undefined,
  }), [search, filters, extra]);
  const rowFiltersKey = JSON.stringify(rowFilters);
  const loadDash = useCallback(() => {
    setDashError('');
    leadReportApi.dashboard(range.from, range.to, countBy, JSON.parse(rowFiltersKey)).then((r: any) => setDash(r.data)).catch((e: any) => setDashError(e.message || 'Could not load the dashboard'));
  }, [range.from, range.to, countBy, rowFiltersKey]);
  useEffect(() => { loadDash(); }, [loadDash]);

  /**
   * The list's params for one tab (no paging). The table, the tab counts and the tiles are all built
   * here and counted by the server with the list's own filter, so every number matches its list.
   */
  const paramsFor = useCallback((t: Tab, f: typeof filters = filters) => {
    const p: any = { search: search || undefined, stageId: f.stageId || undefined, subStageId: (f.stageId && f.subStageId) || undefined, course: f.course || undefined,
      source: f.source || undefined, campaign: f.campaign || undefined, assignedTo: f.assignedTo || undefined, teamManager: f.teamManager || undefined, gender: f.gender || undefined, sort: 'lastEnquiryAt', dir: 'desc',
      priority: extra.priority || undefined, adId: extra.adId || undefined, reEnquiry: extra.reEnquiry || undefined, reached: f.reached || undefined };
    // The dates mean what the dashboard counts by, unless "Dates:" is set. 'auto' = when the
    // selected step happened (no step picked → when the lead came in).
    // 'created' (Leads created): only the leads that came in in the dates. Old leads that enquired
    // again are left out; "Dates: came in or re-enquired" ('enquired') lists them too.
    const period = { dateFrom: range.from, dateTo: range.to, dateField: f.dateField || (countBy === 'activity' ? 'auto' : 'created') };
    switch (t) {
      case 'mine': Object.assign(p, period, { assignedTo: myId }); break;
      case 'dueToday': Object.assign(p, { followUp: 'today', openOnly: '1', sort: 'nextFollowUp', dir: 'asc' }); break;
      case 'overdue': Object.assign(p, { followUp: 'overdue', openOnly: '1', sort: 'nextFollowUp', dir: 'asc' }); break;
      case 'nurture': Object.assign(p, { milestone: 'nurture', stageId: undefined, subStageId: undefined, reached: undefined }); break;
      case 'lost': Object.assign(p, period, { milestone: 'lost', stageId: undefined, subStageId: undefined, reached: undefined, ...(!f.dateField && countBy === 'activity' ? { dateField: 'lost' } : {}) }); break;
      default: Object.assign(p, period);
    }
    return p;
  }, [search, filters, extra, range.from, range.to, myId, countBy]);

  // The table: tab + filters (+ the date range for the period tabs).
  const listParams = useMemo(() => {
    const p: any = { ...paramsFor(tab), page, limit: pageSize };
    if (sort) Object.assign(p, { sort: sort.key, dir: sort.dir }); // a clicked column header wins
    return p;
  }, [paramsFor, tab, page, pageSize, sort]);

  // Every number on the board, as the list would count it: the tabs, and the step tiles (= the "All"
  // list with "Reached: <step>", exactly what clicking the tile or funnel row opens).
  const countSetsKey = useMemo(() => {
    const strip = (p: any) => { const { sort: _s, dir: _d, ...rest } = p; return rest; };
    const sets: Record<string, any> = {};
    TAB_KEYS.forEach(t => { sets[t] = strip(paramsFor(t)); });
    STEP_KEYS.forEach(k => { sets[k] = strip(paramsFor('all', { ...filters, reached: k })); });
    return JSON.stringify(sets);
  }, [paramsFor, filters]);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const countsSeq = useRef(0);
  const loadCounts = useCallback(() => {
    const seq = ++countsSeq.current;
    leadApi.getLeadCounts(JSON.parse(countSetsKey))
      .then((r: any) => { if (seq === countsSeq.current) setCounts(r?.data?.counts || null); })
      .catch(() => { if (seq === countsSeq.current) setCounts(null); });
  }, [countSetsKey]);
  useEffect(() => { loadCounts(); }, [loadCounts]);

  const loadLeads = useCallback(async () => {
    setLoadingLeads(true);
    try {
      const r: any = await leadApi.getLeads(listParams);
      setLeads(r.data?.leads || []); setTotal(r.data?.total || 0); setTotalPages(r.data?.totalPages || 1);
      setUpdatedAt(new Date());
    } catch (e: any) { notify('danger', e.message || 'Could not load leads'); }
    finally { setLoadingLeads(false); }
  }, [listParams]);
  useEffect(() => { loadLeads(); }, [loadLeads]);
  useEffect(() => { setSelected(new Set()); }, [listParams]);

  const refreshAll = () => { loadDash(); loadLeads(); loadCounts(); };
  // Back on this tab after 30 s or more: reload the counts and the list quietly (same page,
  // filters and scroll). Not while a dialog or menu is open or rows are ticked.
  const busyWithSomething = addOpen || assignOpen || importOpen || waOpen || reassignOpen || rangeOpen || !!stageDialog || !!sendFor || !!menuFor || selected.size > 0;
  useRefreshOnReturn(refreshAll, { paused: busyWithSomething });
  const goTab = (t: Tab) => { setTab(t); setPage(1); tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const clearFilters = () => {
    setFilters({ stageId: '', subStageId: '', course: '', source: '', campaign: '', assignedTo: '', teamManager: '', gender: '', reached: '', dateField: '' });
    setExtra({ priority: '', adId: '', reEnquiry: false });
    setSearchInput(''); setSearch(''); setSort(null); setPage(1);
  };
  // Changing the stage clears the sub-stage: sub-stages belong to one stage.
  const setFilter = (k: keyof typeof filters, v: string) => { setFilters(f => ({ ...f, [k]: v, ...(k === 'stageId' ? { subStageId: '' } : {}) })); setPage(1); };
  /** Stage dropdown: a stage the lead is in now, or "reached:<step>" (got there, later stages included). */
  const setStageChoice = (v: string) => {
    setFilters(f => (v.startsWith('reached:') ? { ...f, stageId: '', subStageId: '', reached: v.slice(8) } : { ...f, stageId: v, subStageId: '', reached: '' }));
    setPage(1);
  };
  /** A funnel row opens the list with exactly the leads that row counts. */
  const openFunnelStep = (key: string) => {
    // Only "Reached" changes: the other filters stay, as the tile counted them.
    setFilters(f => ({ ...f, reached: key === 'new' ? '' : key }));
    goTab('all');
  };

  const exportExcel = async () => {
    try {
      const q = new URLSearchParams();
      const { page: _p, limit: _l, ...rest } = listParams;
      Object.entries(rest).forEach(([k, v]) => { if (v) q.append(k, String(v)); });
      const base = leadApi.exportLeads({}).split('?')[0];
      const token = localStorage.getItem('token'); const tenantId = localStorage.getItem('tenantId');
      const resp = await fetch(`${base}?${q.toString()}`, { headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(tenantId && { 'X-Tenant-Id': tenantId }) } });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob(); const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `leads_${istIso(new Date())}.xlsx`; a.click(); URL.revokeObjectURL(a.href);
    } catch (e: any) { notify('danger', e.message || 'Export failed'); }
  };

  const callLead = (l: any) => { leadApi.logCallClick(l._id).catch(() => {}); window.location.href = telHref(l.phone); };

  const saveNewLead = async () => {
    if (!addForm.name.trim() || !addForm.phone.trim()) { notify('danger', 'Name and mobile number are required'); return; }
    setBusy(true);
    try {
      await leadApi.createLead({ name: addForm.name.trim(), phone: addForm.phone.trim(), email: addForm.email.trim() || undefined,
        courseInterest: addForm.course ? [addForm.course.trim()] : [], source: addForm.source });
      setAddOpen(false); setAddForm({ name: '', phone: '', email: '', course: '', source: 'walkin' });
      notify('success', 'Lead added'); refreshAll();
    } catch (e: any) { notify('danger', e.message || 'Could not add the lead'); }
    finally { setBusy(false); }
  };

  const bulkAssign = async () => {
    setBusy(true);
    try {
      const r: any = await leadApi.bulkAssign(assignIds || Array.from(selected), assignTo || null);
      notify('success', r.message || 'Assigned'); setAssignOpen(false); if (!assignIds) setSelected(new Set()); setAssignIds(null); refreshAll();
    } catch (e: any) { notify('danger', e.message || 'Could not assign'); }
    finally { setBusy(false); }
  };

  const importCsv = async () => {
    if (!importFile) return;
    setBusy(true);
    try {
      const r: any = await leadApi.importLeads(await importFile.text());
      notify('success', r.message || `Imported ${r.data?.imported || 0} leads`);
      setImportOpen(false); setImportFile(null); refreshAll();
    } catch (e: any) { notify('danger', e.message || 'Import failed'); }
    finally { setBusy(false); }
  };

  /** Opens WhatsApp for each selected lead with the message filled in (nothing is sent automatically). */
  const sendWhatsApp = () => {
    leads.filter(l => selected.has(l._id) && l.phone).forEach(l => {
      const msg = encodeURIComponent(waMsg.trim() ? waMsg.replace(/\{name\}/gi, l.name) : `Hi ${l.name},`);
      window.open(`https://wa.me/${waNumber(l.phone)}?text=${msg}`, '_blank');
    });
    setWaOpen(false); setSelected(new Set());
  };

  const deleteLead = async (l: any) => {
    setMenuFor(null);
    if (!window.confirm(`Delete the lead "${l.name}"? This cannot be undone. (To hide old leads instead, use Lead Archive.)`)) return;
    try { await leadApi.deleteLead(l._id); notify('success', 'Lead deleted'); refreshAll(); }
    catch (e: any) { notify('danger', e.message || 'Could not delete'); }
  };

  const toggleSort = (key: string) => {
    setSort(s => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' || key === 'nextFollowUp' ? 'asc' : 'desc' }));
    setPage(1);
  };
  const sortMark = (key: string) => (sort?.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '');

  // ── saved views ──
  const currentView = (): Record<string, string> => {
    const v: Record<string, string> = { tab, rangeKey, countBy, ...filters, priority: extra.priority, adId: extra.adId, reEnquiry: extra.reEnquiry ? 'true' : '', search: searchInput,
      ...(sort ? { sort: sort.key, dir: sort.dir } : {}), ...(rangeKey === 'custom' ? { dateFrom: custom.from, dateTo: custom.to } : {}) };
    Object.keys(v).forEach(k => { if (!v[k]) delete v[k]; });
    return v;
  };
  const applyView = (id: string) => {
    const v = views.find(x => x._id === id); if (!v) return;
    const f = v.filters || {};
    setTab((f.tab as Tab) || 'all');
    setRangeKey((f.rangeKey as RangeKey) || 'this_month');
    if (f.rangeKey === 'custom') setCustom({ from: f.dateFrom || '', to: f.dateTo || '' });
    setFilters({ stageId: f.stageId || '', subStageId: f.subStageId || '', course: f.course || '', source: f.source || '', campaign: f.campaign || '', assignedTo: f.assignedTo || '', teamManager: f.teamManager || '', gender: f.gender || '', reached: f.reached || '', dateField: f.dateField || '' });
    if (f.countBy === 'created' || f.countBy === 'activity') setCountBy(f.countBy);
    setExtra({ priority: f.priority || '', adId: f.adId || '', reEnquiry: f.reEnquiry === 'true' });
    setSearchInput(f.search || ''); setSearch(f.search || '');
    setSort(f.sort ? { key: f.sort, dir: f.dir === 'asc' ? 'asc' : 'desc' } : null);
    setPage(1);
  };
  const saveView = async () => {
    const name = window.prompt('Name this view (e.g. "My overdue hot leads")');
    if (!name?.trim()) return;
    const shared = isAdmin ? window.confirm('Share this view with the whole team?') : false;
    try { await leadApi.saveView(name.trim(), currentView(), shared); loadViews(); notify('success', `View "${name.trim()}" saved`); }
    catch (e: any) { notify('danger', e.message || 'Could not save the view'); }
  };
  const deleteView = async (id: string) => {
    const v = views.find(x => x._id === id);
    if (!v || !window.confirm(`Delete the view "${v.name}"?`)) return;
    try { await leadApi.deleteView(id); loadViews(); } catch (e: any) { notify('danger', e.message || 'Could not delete'); }
  };

  const allChecked = leads.length > 0 && leads.every(l => selected.has(l._id));
  const toggleAll = () => setSelected(allChecked ? new Set() : new Set(leads.map(l => l._id)));
  const toggleOne = (id: string) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  /** The filters in use, in words ("Kavitha Reddy · Meta Ads"), for the line above the tiles. */
  function activeFilterSummary(): string {
    const parts: string[] = [];
    if (filters.reached) parts.push(`Reached: ${REACHED_STEPS.find(([k]) => k === filters.reached)?.[1] || filters.reached}`);
    if (filters.stageId) {
      parts.push(`Now in: ${stages.find(x => x._id === filters.stageId)?.name || 'a stage'}`);
      const sub = filters.subStageId && (subStagesByStage[filters.stageId] || []).find(x => x._id === filters.subStageId);
      if (sub) parts.push(sub.name);
    }
    if (filters.dateField) parts.push(`Dates: ${DATE_FIELDS.find(([k]) => k === filters.dateField)?.[1] || filters.dateField}`);
    if (filters.course) parts.push(filters.course);
    if (filters.source) parts.push(SOURCE_LABEL[filters.source] || filters.source.replace(/_/g, ' '));
    if (filters.campaign) parts.push(`Campaign: ${filters.campaign}`);
    if (filters.assignedTo) { const u = staff.find(x => x._id === filters.assignedTo); parts.push(u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email : 'One counsellor'); }
    if (filters.teamManager) parts.push(`Team: ${managers.find(m => m._id === filters.teamManager)?.name || 'one manager'}`);
    if (filters.gender) parts.push(filters.gender === 'unknown' ? 'Gender unknown' : filters.gender === 'male' ? 'Male' : 'Female');
    if (extra.priority) parts.push(extra.priority[0].toUpperCase() + extra.priority.slice(1));
    if (extra.adId) parts.push('One ad');
    if (extra.reEnquiry) parts.push('Enquired again');
    if (search) parts.push(`Search “${search}”`);
    return parts.join(' · ');
  }
  const tiles = dash?.tiles;
  const allCount = counts?.all;
  // Share of Total Leads: only when every step counts the same leads (Leads created); by activity each step is different leads.
  const shareOf = (n?: number) => (countBy === 'created' && n !== undefined && allCount ? Math.round((n / allCount) * 1000) / 10 : null);
  // The "new · re-enquired" split comes from the dashboard; shown only while it adds up to the exact total.
  const showSplit = !!tiles && (tiles.total.reEnquired || 0) > 0 && allCount !== undefined && (tiles.total.count || 0) + (tiles.total.reEnquired || 0) === allCount;
  const funnelSteps = (dash?.funnel || []).map((s: any) => ({ ...s, count: s.key === 'new' ? allCount : counts?.[s.key] }))
    .map((s: any, i: number, arr: any[]) => ({ ...s, fromPrevious: countBy === 'created' && i > 0 && arr[i - 1].count ? Math.round(((s.count || 0) / arr[i - 1].count) * 1000) / 10 : null }));
  const filterSummary = activeFilterSummary();
  const TABS: { key: Tab; label: string; icon: string; count?: number }[] = [
    { key: 'all', label: 'All Leads', icon: 'bi-collection', count: counts?.all },
    { key: 'mine', label: 'My Leads', icon: 'bi-person', count: counts?.mine },
    { key: 'dueToday', label: 'Due Today', icon: 'bi-calendar-event', count: counts?.dueToday },
    { key: 'overdue', label: 'Overdue', icon: 'bi-exclamation-triangle', count: counts?.overdue },
    { key: 'nurture', label: 'Nurture', icon: 'bi-flower1', count: counts?.nurture },
    { key: 'lost', label: 'Lost', icon: 'bi-x-circle', count: counts?.lost },
  ];

  return (
    <div className="ldb-page">
      {/* ── top bar ── */}
      <div className="ldb-topbar">
        <div className="ldb-search">
          <i className="bi bi-search" aria-hidden="true" />
          <input ref={searchRef} value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="Search leads by name, mobile, email…" aria-label="Search leads" />
          <kbd>Ctrl + K</kbd>
        </div>
        <div className="ldb-seg" role="group" aria-label="View">
          <button type="button" className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}><i className="bi bi-table" /> Table</button>
          <button type="button" className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><i className="bi bi-kanban" /> Board</button>
        </div>
        {canImport && <button className="ldb-btn" onClick={() => { setImportFile(null); setImportOpen(true); }}><i className="bi bi-upload" /> Import</button>}
        <button className="ldb-btn-primary" onClick={() => setAddOpen(true)}><i className="bi bi-plus-lg" /> Add Lead</button>
      </div>

      {myActivity && (
        <div className="ldb-today" aria-label="Your activity today">
          <strong>Your day:</strong>
          <span><i className="bi bi-telephone" /> {myActivity.todayByType?.call || 0} calls</span>
          <span><i className="bi bi-whatsapp" /> {myActivity.todayByType?.whatsapp || 0} WhatsApp</span>
          <span><i className="bi bi-sticky" /> {myActivity.todayByType?.note || 0} notes</span>
          <span><i className="bi bi-signpost-split" /> {myActivity.todayByType?.stage_change || myActivity.todayByType?.status_change || 0} stage moves</span>
          <span><i className="bi bi-bullseye" /> {myActivity.uniqueleadsTouchedToday || 0} leads touched</span>
          <span className="ldb-today-sub">Week {myActivity.weekActivities ?? 0} · Month {myActivity.monthActivities ?? 0}</span>
        </div>
      )}

      <header className="ldb-head">
        <div>
          <h1>Lead Dashboard</h1>
          <p>Track lead pipeline, conversions and team performance</p>
        </div>
        <div className="ldb-head-controls">
        <div className="ldb-countby" role="radiogroup" aria-label="Count by">
          <button role="radio" aria-checked={countBy === 'activity'} className={countBy === 'activity' ? 'active' : ''} onClick={() => { setCountBy('activity'); setPage(1); }}
            title="Each step is counted on the day it happened. A 3-month-old lead that reserves a seat today counts as today's seat reservation.">Happened in these dates</button>
          <button role="radio" aria-checked={countBy === 'created'} className={countBy === 'created' ? 'active' : ''} onClick={() => { setCountBy('created'); setPage(1); }}
            title="Leads that came in during these dates, and how far they got. Best for judging sources and campaigns.">Leads created in these dates</button>
        </div>
        <div className="ldb-range" onClick={e => e.stopPropagation()}>
          <button className="ldb-range-btn" onClick={() => setRangeOpen(o => !o)} aria-haspopup="listbox" aria-expanded={rangeOpen}>
            <i className="bi bi-calendar3" /> {prettyRange(range)} <i className="bi bi-chevron-down" />
          </button>
          {rangeOpen && (
            <div className="ldb-range-menu" role="listbox">
              {(Object.keys(RANGE_LABEL) as RangeKey[]).map(k => (
                <button key={k} role="option" aria-selected={rangeKey === k} className={rangeKey === k ? 'active' : ''}
                  onClick={() => { setRangeKey(k); setPage(1); if (k !== 'custom') setRangeOpen(false); }}>{RANGE_LABEL[k]}</button>
              ))}
              {rangeKey === 'custom' && (
                <div className="ldb-range-custom">
                  <input type="date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} aria-label="From" />
                  <input type="date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} aria-label="To" />
                  <button className="ldb-btn-primary ldb-btn-sm" onClick={() => setRangeOpen(false)}>Apply</button>
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      </header>

      {toast && <div className={`alert alert-${toast.type} py-2`}>{toast.text}</div>}
      {dashError && <div className="alert alert-danger py-2">{dashError}</div>}

      {/* ── tiles ── */}
      {filterSummary && (
        <div className="ldb-filtered-note" role="status">
          <i className="bi bi-funnel" aria-hidden="true" />
          <span><b>Filtered:</b> {filterSummary}. Every number below counts only these leads.</span>
          <button type="button" className="ldb-link" onClick={clearFilters}>Clear filters</button>
        </div>
      )}
      <section className="ldb-tiles" aria-label="Headline numbers">
        <div className="ldb-tile ldb-tile-hero">
          <span className="ldb-tile-icon" aria-hidden="true"><i className="bi bi-people" /></span>
          <div>
            <div className="ldb-tile-label">Total Leads</div>
            <div className="ldb-tile-row">
              <span className="ldb-tile-value">{fmtN(allCount)}</span>
              {tiles?.total.changePct !== null && tiles?.total.changePct !== undefined && (
                <span className={`ldb-change ${tiles.total.changePct >= 0 ? 'up' : 'down'}`}>
                  <i className={`bi ${tiles.total.changePct >= 0 ? 'bi-arrow-up' : 'bi-arrow-down'}`} aria-hidden="true" />
                  {Math.abs(tiles.total.changePct)}%<span className="ldb-change-sub">vs. previous period</span>
                </span>
              )}
            </div>
            {showSplit && (
              <div className="ldb-tile-split" title="Re-enquired: older leads that filled a form again in these dates. Not counted in the funnel or conversion %.">
                {fmtN(tiles.total.count)} new · <span className="ldb-tile-re">🔁 {fmtN(tiles.total.reEnquired)} re-enquired</span>
              </div>
            )}
            {/* Leads created counts new leads only; older leads that enquired again are one click away. */}
            {countBy === 'created' && !filters.dateField && (tiles?.total.reEnquired || 0) > 0 && (
              <button type="button" className="ldb-tile-split ldb-link" onClick={() => setFilter('dateField', 'enquired')}
                title="Older leads that filled a form again in these dates. Not counted above. Click to list them with the new ones.">
                <span className="ldb-tile-re">🔁 {fmtN(tiles.total.reEnquired)} older {tiles.total.reEnquired === 1 ? 'lead' : 'leads'} enquired again</span> · not counted
              </button>
            )}
          </div>
        </div>
        {([['connected', 'Connected', 'bi-telephone'], ['qualified', 'Qualified', 'bi-bullseye'], ['demoAttended', 'Demo Attended', 'bi-calendar-check'],
          ['seatReserved', 'Seat Reserved', 'bi-person-workspace'], ['enrolled', 'Enrolled', 'bi-mortarboard']] as [string, string, string][]).map(([k, label, icon]) => (
          <div className="ldb-tile" key={k}>
            <span className="ldb-tile-icon" aria-hidden="true"><i className={`bi ${icon}`} /></span>
            <div>
              <div className="ldb-tile-label">{label}</div>
              <div className="ldb-tile-row">
                <span className="ldb-tile-value">{fmtN(counts?.[k])}</span>
                {shareOf(counts?.[k]) !== null && <span className="ldb-tile-pct">{shareOf(counts?.[k])}%</span>}
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* ── funnel / trend / tasks ── */}
      <section className="ldb-cards">
        <div className="ldb-card">
          <h2>Conversion Funnel</h2>
          <p className="ldb-card-sub">
            {countBy === 'activity'
              ? 'Reached each stage in these dates, counted on the day it happened, whatever the lead\u2019s age.'
              : 'Leads created in these dates, and how many of them reached each stage.'}
          </p>
          {dash ? (
            <div className="ldb-funnel">
              <FunnelChart steps={funnelSteps.map((s: any) => ({ ...s, count: s.count || 0 }))} />
              <table className="ldb-mini-table">
                <thead><tr><th>Reached</th><th className="num">Leads</th>{countBy === 'created' && <th className="num">Conversion</th>}</tr></thead>
                <tbody>
                  {funnelSteps.map((s: any, i: number) => (
                    <tr key={s.key} className="ldb-click-row" onClick={() => openFunnelStep(s.key)} title={`Show these ${s.count} leads`}>
                      <td><span className="ldb-dot" style={{ background: FUNNEL_RAMP[i] }} aria-hidden="true" />{s.label}</td>
                      <td className="num">{fmtN(s.count)}</td>
                      {countBy === 'created' && <td className="num" title="Share of the previous stage">{s.fromPrevious === null ? '–' : `${s.fromPrevious}%`}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="ldb-skeleton" />}
          <p className="ldb-footnote">
            Each row includes leads that went further (Seat Reserved includes Enrolled). Each number is the list you get by clicking its row.
            {countBy === 'activity' && ' Different leads sit at each step, so there is no step conversion % here; switch to \u201cLeads created\u201d for that.'}
            {' '}Demo Attended counts only when a demo meeting is marked attended.
          </p>
        </div>

        <div className="ldb-card">
          <div className="ldb-card-head">
            <h2>Lead Trend</h2>
            <div className="ldb-legend" aria-hidden="true">
              <span><span className="ldb-key" style={{ background: SERIES.total }} />Total Leads</span>
              <span><span className="ldb-key" style={{ background: SERIES.qualified }} />Qualified</span>
            </div>
          </div>
          {dash ? <TrendChart points={dash.trend.points} /> : <div className="ldb-skeleton" />}
        </div>

        <div className="ldb-card">
          <div className="ldb-card-head">
            <h2><i className="bi bi-check2-square" aria-hidden="true" /> Follow-up Tasks</h2>
            <button className="ldb-link" onClick={() => navigate('/follow-up-queue')}>View All</button>
          </div>
          <ul className="ldb-tasks">
            {([['dueToday', 'Due Today', 'bi-calendar-event', 'warn', 'dueToday'], ['overdue', 'Overdue', 'bi-exclamation-triangle', 'bad', 'overdue'],
              ['upcoming7', 'Upcoming (Next 7 Days)', 'bi-calendar-week', 'info', null], ['nurture', 'Nurture / Future Leads', 'bi-flower1', 'info', 'nurture']] as [string, string, string, string, Tab | null][]).map(([k, label, icon, tone, t]) => (
              <li key={k}>
                <button onClick={() => (t ? goTab(t) : navigate('/follow-up-queue'))}>
                  <i className={`bi ${icon} ldb-task-icon ${tone}`} aria-hidden="true" />
                  <span className="ldb-task-label">{label}</span>
                  <span className={`ldb-count ${tone}`}>{fmtN(k === 'upcoming7' ? dash?.tasks?.[k] : counts?.[k])}</span>
                  <i className="bi bi-chevron-right" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <p className="ldb-footnote">Follow-ups show what is due now, whatever the dates above.</p>
        </div>
      </section>

      {/* ── Lost leads that came back (services/leadComebackService.comebackReport) ── */}
      {dash?.comebacks && (
        <section className="ldb-card ldb-comeback" aria-label="Came back after Lost">
          <div className="ldb-card-head">
            <h2><i className="bi bi-arrow-repeat" aria-hidden="true" /> Came back after Lost</h2>
            {dash.comebacks.total > 0 && (
              <span className="ldb-comeback-sum">
                <b>{fmtN(dash.comebacks.total)}</b> came back · <b>{fmtN(dash.comebacks.reopened)}</b> reopened · <b>{fmtN(dash.comebacks.enrolled)}</b> enrolled since
              </span>
            )}
          </div>
          {dash.comebacks.total === 0 ? (
            <p className="ldb-card-sub m-0">No Lost lead enquired again in these dates.</p>
          ) : (
            <div className="ldb-comeback-scroll">
              <table className="ldb-mini-table">
                <thead><tr><th>Campaign</th><th className="num">Came back</th><th className="num">Reopened</th><th className="num">Enrolled since</th><th className="num">Avg. days Lost</th></tr></thead>
                <tbody>
                  {dash.comebacks.rows.map((r: any) => (
                    <tr key={`${r.campaign || ''}|${r.channel || ''}`}>
                      <td>{r.campaign || <span className="text-muted">No campaign ({COMEBACK_CHANNEL[r.channel] || String(r.channel || 'other').replace(/_/g, ' ')})</span>}</td>
                      <td className="num">{fmtN(r.count)}</td>
                      <td className="num">{fmtN(r.reopened)}</td>
                      <td className="num">{fmtN(r.enrolled)}</td>
                      <td className="num">{r.avgDaysLost === null ? '–' : fmtN(r.avgDaysLost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="ldb-footnote">Counted on the day they enquired again, in the dates above. Use the “Enquired again” filter below to see the leads.{dash.filtered ? ' The filters below are not applied to this table.' : ''}</p>
        </section>
      )}

      {/* ── tabs ── */}
      <div className="ldb-tabs" role="tablist" ref={tableRef}>
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''} onClick={() => { setTab(t.key); setPage(1); }}>
            <i className={`bi ${t.icon}`} aria-hidden="true" /> {t.label}{t.count !== undefined ? ` (${fmtN(t.count)})` : ''}
          </button>
        ))}
      </div>

      {/* ── filters ── */}
      <div className="ldb-filters">
        <select value={filters.reached ? `reached:${filters.reached}` : filters.stageId} onChange={e => setStageChoice(e.target.value)} aria-label="Stage" disabled={tab === 'nurture' || tab === 'lost'}>
          <option value="">Stage: All</option>
          <optgroup label="Now in this stage">
            {stages.map(s => <option key={s._id} value={s._id}>Now in: {s.name}</option>)}
          </optgroup>
          <optgroup label="Reached (includes later stages)">
            {REACHED_STEPS.map(([k, label]) => <option key={k} value={`reached:${k}`}>Reached: {label}</option>)}
          </optgroup>
        </select>
        {filters.stageId && tab !== 'nurture' && tab !== 'lost' && (subStagesByStage[filters.stageId] || []).length > 0 && (
          <select value={filters.subStageId} onChange={e => setFilter('subStageId', e.target.value)} aria-label="Sub-stage">
            <option value="">Sub-stage: All</option>
            {subStagesByStage[filters.stageId].map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
        )}
        <select value={filters.dateField} onChange={e => setFilter('dateField', e.target.value)} aria-label="What the dates mean" disabled={tab === 'dueToday' || tab === 'overdue' || tab === 'nurture'}
          title="Which date the date range at the top applies to">
          <option value="">Dates: {countBy === 'activity' ? 'when the step happened' : 'lead came in'}</option>
          {DATE_FIELDS.map(([k, label]) => <option key={k} value={k}>Dates: {label}</option>)}
        </select>
        <select value={filters.course} onChange={e => setFilter('course', e.target.value)} aria-label="Course">
          <option value="">Course: All</option>
          {(dash?.options?.mainCourses || []).length > 0 ? (<>
            <optgroup label="Main courses">{(dash.options.mainCourses as string[]).map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
            {otherCourses(dash?.options?.courses, dash.options.mainCourses).length > 0 && (
              <optgroup label="Other courses">{otherCourses(dash?.options?.courses, dash.options.mainCourses).map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
            )}
          </>) : (dash?.options?.courses || []).map((c: string) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={filters.source} onChange={e => setFilter('source', e.target.value)} aria-label="Source">
          <option value="">Source: All</option>
          {sources.map(s => <option key={s} value={s}>{SOURCE_LABEL[s] || s.replace(/_/g, ' ')}</option>)}
        </select>
        <select value={filters.campaign} onChange={e => setFilter('campaign', e.target.value)} aria-label="Campaign">
          <option value="">Campaign: All</option>
          {(dash?.options?.campaigns || []).map((c: string) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={filters.assignedTo} onChange={e => setFilter('assignedTo', e.target.value)} aria-label="Counsellor" disabled={tab === 'mine'}>
          <option value="">Counsellor: All</option>
          {staff.map(u => <option key={u._id} value={u._id}>{`${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email}</option>)}
        </select>
        {managers.length > 0 && (
          <select value={filters.teamManager} onChange={e => setFilter('teamManager', e.target.value)} aria-label="Team manager" title="The leads of a manager and their Sales Team">
            <option value="">Team manager: All</option>
            {managers.map(m => <option key={m._id} value={m._id}>{m.name}{m.team ? ` (${m.team})` : ''}</option>)}
          </select>
        )}
        <select value={filters.gender} onChange={e => setFilter('gender', e.target.value)} aria-label="Gender" title="Guessed from the lead's name, or set on the lead page">
          <option value="">Gender: All</option>
          <option value="male">Male</option><option value="female">Female</option><option value="unknown">Unknown</option>
        </select>
        <select value={extra.priority} onChange={e => { setExtra(x => ({ ...x, priority: e.target.value })); setPage(1); }} aria-label="Priority">
          <option value="">Priority: All</option>
          <option value="hot">Hot</option><option value="warm">Warm</option><option value="cold">Cold</option>
        </select>
        {ads.length > 0 && (
          <select value={extra.adId} onChange={e => { setExtra(x => ({ ...x, adId: e.target.value })); setPage(1); }} aria-label="Ad" title="Leads that came from one ad">
            <option value="">Ad: All</option>
            {ads.map(a => <option key={a.adId} value={a.adId}>{a.adId.startsWith('form:') ? `Lead form ${a.adId.slice(5)}` : [a.campaignName, a.adName || a.adSetName || a.adId].filter(Boolean).join(' › ')} ({a.leads})</option>)}
          </select>
        )}
        <button type="button" className={`ldb-toggle${extra.reEnquiry ? ' on' : ''}`} aria-pressed={extra.reEnquiry} onClick={() => { setExtra(x => ({ ...x, reEnquiry: !x.reEnquiry })); setPage(1); }}
          title="Leads that enquired again and have not been worked since"><i className="bi bi-arrow-repeat" /> Enquired again</button>
        <select value="" onChange={e => { const v = e.target.value; if (v === '__save') saveView(); else if (v.startsWith('__del:')) deleteView(v.slice(6)); else if (v) applyView(v); }} aria-label="Saved views">
          <option value="">Saved views…</option>
          {views.map(v => <option key={v._id} value={v._id}>{v.name}{v.shared ? ' (team)' : ''}</option>)}
          <option value="__save">+ Save these filters as a view</option>
          {views.filter(v => v.mine).map(v => <option key={`d${v._id}`} value={`__del:${v._id}`}>Delete “{v.name}”</option>)}
        </select>
        {(Object.values(filters).some(Boolean) || extra.priority || extra.adId || extra.reEnquiry || searchInput) && (
          <button type="button" className="ldb-link" onClick={clearFilters} title="Reset every filter and the search"><i className="bi bi-x-circle" /> Clear filters</button>
        )}
        <div className="ldb-filters-right">
          <UpdatedAgo at={updatedAt} onRefresh={refreshAll} busy={loadingLeads} />
          {canBulk && <button className="ldb-reassign-btn" onClick={() => setReassignOpen(true)} title="Share leads between counsellors (round robin), optionally changing their stage"><i className="bi bi-people" /> Bulk reassign</button>}
          <button className="ldb-icon-btn" onClick={exportExcel} title="Export to Excel" aria-label="Export to Excel"><i className="bi bi-download" /></button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="ldb-bulk">
          <strong>{selected.size} selected</strong>
          {canBulk && <button onClick={() => setStageDialog({ leadIds: Array.from(selected) })}>Move stage</button>}
          {canBulk && <button onClick={() => { setAssignIds(null); setAssignTo(''); setAssignOpen(true); }}>Assign</button>}
          {canBulk && <button onClick={() => setReassignOpen(true)}>Share between counsellors</button>}
          <button onClick={() => { setWaMsg(''); setWaOpen(true); }}><i className="bi bi-whatsapp" /> WhatsApp</button>
          <button className="ldb-link" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      {/* ── board (Kanban) ── */}
      {view === 'board' && <div className="ldb-board"><LeadKanbanPage /></div>}

      {/* ── table ── */}
      {view === 'table' && (<>
      <div className="ldb-resultbar" aria-live="polite">
        <span><b>{loadingLeads && !leads.length ? '…' : fmtN(total)}</b> lead{total === 1 ? '' : 's'} {filterSummary ? 'match these filters' : 'in this list'}</span>
        {totalPages > 1 && <span className="ldb-muted">Page {page} of {totalPages}</span>}
      </div>
      <TopScrollbar target={tableWrap} />
      <div className="ldb-table-wrap" ref={tableWrap}>
        <table className="ldb-table">
          <thead>
            <tr>
              <th className="ldb-check"><input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="Select all on this page" /></th>
              <th className="ldb-th-sort" aria-sort={sort?.key === 'name' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}><button type="button" onClick={() => toggleSort('name')}>Student / Lead{sortMark('name')}</button></th>
              <th>Course Interest</th><th>Source</th><th>Stage</th>
              <th className="ldb-th-sort"><button type="button" onClick={() => toggleSort('lastContactedAt')}>Last Contact{sortMark('lastContactedAt')}</button></th>
              <th className="ldb-th-sort"><button type="button" onClick={() => toggleSort('nextFollowUp')}>Next Follow-up{sortMark('nextFollowUp')}</button></th>
              <th>Counsellor</th>
              <th className="ldb-th-sort"><button type="button" onClick={() => toggleSort('createdAt')} title="When the lead first came in">Arrived{sortMark('createdAt')}</button></th>
              <th className="ldb-actions-h">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loadingLeads && !leads.length ? (
              <tr><td colSpan={10} className="ldb-empty">Loading…</td></tr>
            ) : !leads.length ? (
              <tr><td colSpan={10} className="ldb-empty">No leads here.</td></tr>
            ) : leads.map(l => {
              const stage = typeof l.stageId === 'object' ? l.stageId : null;
              const owner = l.assignedTo ? `${l.assignedTo.firstName || ''} ${l.assignedTo.lastName || ''}`.trim() : '';
              const fu = l.nextFollowUp ? new Date(l.nextFollowUp) : null;
              const fuTone = !fu ? '' : fu.getTime() < Date.now() ? 'bad' : sameDay(fu, new Date()) ? 'warn' : 'soon';
              const lastContact = l.lastContactedAt || l.telecallerMetrics?.lastActionAt;
              return (
                <tr key={l._id} className={selected.has(l._id) ? 'selected' : ''}>
                  <td className="ldb-check ldb-c-check"><input type="checkbox" checked={selected.has(l._id)} onChange={() => toggleOne(l._id)} aria-label={`Select ${l.name}`} /></td>
                  <td className="ldb-c-person">
                    <div className="ldb-person-row">
                    <button className="ldb-person" onClick={() => navigate(`/leads/${l._id}`)}>
                      <span className="ldb-avatar" aria-hidden="true">{initials(l.name)}</span>
                      <span>
                        <span className="ldb-name">{l.name}
                          {l.priority && l.priority !== 'cold' && <span className={`ldb-prio ${l.priority}`} title={`Priority: ${l.priority}`}>{l.priority === 'hot' ? 'Hot' : 'Warm'}</span>}
                          {(() => {
                            // Re-enquired in the dates shown (or, with no dates, not worked since): the pill; else the old 🔁 mark.
                            const re = reEnquiredPill(l, range.from);
                            if (re) return <span className="ldb-repill" title={re.title}>🔁 {re.text}</span>;
                            return l.reEnquiryUnseen ? <span className="ldb-reenq" title="Enquired again — not worked since">🔁</span> : null;
                          })()}
                        </span>
                        <span className="ldb-sub">{displayPhone(l.phone)}{phoneNeedsCheck(l.phone) && <span title="This number can't be read as a phone number. Please check and correct it." style={{ marginLeft: 6, padding: '1px 7px', borderRadius: 999, background: '#FEF3C7', color: '#92400E', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>Check number</span>}</span>
                      </span>
                    </button>
                    <CopyPhone phone={l.phone} />
                    </div>
                  </td>
                  <td className="ldb-c-course" data-label="Course" title={courseAskTitle(l) || undefined}>{coursesLatestFirst(l).slice(0, 2).map((c: string, i: number) => <span key={c} className="ldb-chip">{c}{i === 0 && (l.courseInterest || []).length > 1 && <span className="ldb-chip-new">latest</span>}</span>)}{!l.courseInterest?.length && <span className="ldb-muted">—</span>}</td>
                  <td className="ldb-nowrap ldb-c-source" data-label="Source"><i className={`bi ${SOURCE_ICON[l.source] || 'bi-dot'} ldb-src-icon`} aria-hidden="true" /> {SOURCE_LABEL[l.source] || (l.source || '').replace(/_/g, ' ')}{l.sourceDetails?.via === 'chatgpt' && <span className="ldb-via" title="Came from a link in a ChatGPT answer (free, not an ad)"><i className="bi bi-stars" aria-hidden="true" /> via ChatGPT</span>}</td>
                  <td className="ldb-c-stage" data-label="Stage">
                    <span className="ldb-stage" style={{ ['--stage' as any]: stage?.color || '#64748b' }}>{stage?.name || '—'}</span>
                    {l.subStageId?.name && <span className="ldb-sub">{l.subStageId.name}</span>}
                  </td>
                  <td className="ldb-nowrap ldb-c-last" data-label="Last contact">{lastContact ? when(lastContact) : <span className="ldb-muted">—</span>}<FirstCallLine fc={l.firstCall} /></td>
                  <td className="ldb-nowrap ldb-c-fu" data-label="Follow-up">{fu ? <span className={`ldb-fu ${fuTone}`}><i className="bi bi-calendar3" aria-hidden="true" /> {when(l.nextFollowUp)}</span> : <span className="ldb-muted">—</span>}</td>
                  <td className="ldb-c-owner" data-label="Counsellor">{owner ? <span className="ldb-owner"><span className="ldb-avatar ldb-avatar-sm" aria-hidden="true">{initials(owner)}</span><span>{owner}</span></span> : <span className="ldb-muted">Unassigned</span>}</td>
                  <td className="ldb-nowrap ldb-c-arr" data-label="Arrived" title={l.createdAt ? new Date(l.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : undefined}>{l.createdAt ? <><i className="bi bi-box-arrow-in-down-right ldb-src-icon" aria-hidden="true" /> {when(l.createdAt)}{ageDays(l.createdAt) > 0 && <span className="ldb-sub">{ageDays(l.createdAt)} day{ageDays(l.createdAt) === 1 ? '' : 's'} old</span>}</> : <span className="ldb-muted">—</span>}</td>
                  <td className="ldb-actions">
                    <button className="ldb-icon-btn" onClick={() => callLead(l)} title={`Call ${l.name}`} aria-label={`Call ${l.name}`}><i className="bi bi-telephone" /></button>
                    <button className="ldb-icon-btn" onClick={() => setSendFor(l._id)} title="Send brochure, placements, location or links on WhatsApp" aria-label={`Send details to ${l.name}`}><i className="bi bi-send" /></button>
                    <button className="ldb-icon-btn" onClick={() => navigate(`/leads/${l._id}`)} title="Open and edit" aria-label={`Open ${l.name}`}><i className="bi bi-pencil" /></button>
                    <ActionMenu
                      trigger={<i className="bi bi-three-dots" />}
                      buttonClassName="ldb-icon-btn"
                      ariaLabel={`More actions for ${l.name}`}
                      title={l.name}
                      items={[
                        { label: 'View details', icon: 'bi-box-arrow-up-right', onSelect: () => navigate(`/leads/${l._id}`) },
                        { label: 'Call', icon: 'bi-telephone', onSelect: () => callLead(l) },
                        { label: l.assignedTo ? 'Reassign' : 'Assign', icon: 'bi-person-check', hidden: !canBulk, onSelect: () => { setAssignIds([l._id]); setAssignTo(l.assignedTo?._id || (typeof l.assignedTo === 'string' ? l.assignedTo : '') || ''); setAssignOpen(true); } },
                        { label: 'Move stage', icon: 'bi-arrow-left-right', onSelect: () => setStageDialog({ leadIds: [l._id], currentStageId: stage?._id, currentSubStageId: l.subStageId?._id || null }) },
                        { label: 'WhatsApp', icon: 'bi-whatsapp', href: `https://wa.me/${waNumber(l.phone || '')}` },
                        { label: 'Delete', icon: 'bi-trash', danger: true, hidden: !canDelete, onSelect: () => deleteLead(l) },
                      ]}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="ldb-pager">
        <span className="ldb-muted">
          {fmtN(total)} lead{total === 1 ? '' : 's'} ·{' '}
          <label className="ldb-pagesize">Show
            <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }} aria-label="Leads per page">
              {[25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
            </select> per page</label>
        </span>
        <div>
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      </div>
      </>)}

      {sendFor && <SendResourcesDialog leadId={sendFor} onClose={() => setSendFor(null)} onSent={m => notify('success', m)} />}
      <Modal isOpen={importOpen} onClose={() => setImportOpen(false)} title="Import leads from CSV" size="small">
        <p className="small text-muted mb-2">Columns: <strong>Name, Email, Phone, Source, Course Interest, Notes</strong>. Name and Phone are required. Duplicate phone numbers are skipped.</p>
        <label className="ldb-drop">
          <input type="file" accept=".csv,text/csv" onChange={e => setImportFile(e.target.files?.[0] || null)} />
          <i className={`bi ${importFile ? 'bi-file-earmark-check' : 'bi-cloud-arrow-up'}`} aria-hidden="true" />
          <span>{importFile ? importFile.name : 'Choose a CSV file'}</span>
        </label>
        <div className="d-flex justify-content-end gap-2 mt-3">
          <button className="btn btn-outline-secondary btn-sm" onClick={() => setImportOpen(false)}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={!importFile || busy} onClick={importCsv}>{busy ? 'Importing…' : 'Import'}</button>
        </div>
      </Modal>

      <Modal isOpen={waOpen} onClose={() => setWaOpen(false)} title={`WhatsApp ${selected.size} lead${selected.size === 1 ? '' : 's'}`} size="small">
        <p className="small text-muted mb-2">Opens a WhatsApp chat for each lead with this message filled in — you press send in each. <code>{'{name}'}</code> is replaced by the lead's name.</p>
        <textarea className="form-control" rows={4} value={waMsg} onChange={e => setWaMsg(e.target.value)} placeholder="Hi {name}, thanks for your interest in CodeBegun…" maxLength={1000} />
        <div className="d-flex justify-content-end gap-2 mt-3">
          <button className="btn btn-outline-secondary btn-sm" onClick={() => setWaOpen(false)}>Cancel</button>
          <button className="btn btn-success btn-sm" onClick={sendWhatsApp}><i className="bi bi-whatsapp" /> Open {selected.size} chat{selected.size === 1 ? '' : 's'}</button>
        </div>
      </Modal>

      <BulkReassignDialog
        open={reassignOpen}
        onClose={() => setReassignOpen(false)}
        selectedIds={Array.from(selected)}
        filterParams={listParams}
        matchingTotal={total}
        onChanged={(message) => { notify('success', message); setSelected(new Set()); refreshAll(); }}
      />

      <StageChangeDialog
        open={!!stageDialog}
        onClose={() => setStageDialog(null)}
        leadIds={stageDialog?.leadIds || []}
        currentStageId={stageDialog?.currentStageId}
        currentSubStageId={stageDialog?.currentSubStageId}
        onDone={(outcome, message) => { notify('success', message); if (outcome === 'bulk') setSelected(new Set()); refreshAll(); }}
      />

      <Modal isOpen={assignOpen} onClose={() => { setAssignOpen(false); setAssignIds(null); }} title={assignIds ? `Assign ${leads.find(x => x._id === assignIds[0])?.name || 'lead'}` : `Assign ${selected.size} lead${selected.size === 1 ? '' : 's'}`} size="medium">
        {assignOpen && <LeadAssigneePicker value={assignTo} onChange={setAssignTo} unassignLabel="Unassign" currentOwnerId={assignIds?.length === 1 ? (leads.find(x => x._id === assignIds[0])?.assignedTo?._id || null) : null} />}
        <div className="d-flex justify-content-end gap-2">
          <button className="btn btn-outline-secondary btn-sm" onClick={() => setAssignOpen(false)}>Cancel</button>
          <button className="btn btn-primary btn-sm" onClick={bulkAssign} disabled={busy}>{busy ? 'Assigning…' : 'Assign'}</button>
        </div>
      </Modal>

      <Modal isOpen={addOpen} onClose={() => setAddOpen(false)} title="Add lead" size="small">
        <div className="d-flex flex-column gap-2">
          <label className="small fw-semibold">Name<input className="form-control" value={addForm.name} onChange={e => setAddForm(f => ({ ...f, name: e.target.value }))} autoFocus /></label>
          <label className="small fw-semibold">Mobile number<input className="form-control" inputMode="tel" value={addForm.phone} onChange={e => setAddForm(f => ({ ...f, phone: e.target.value }))} /></label>
          <label className="small fw-semibold">Email <span className="text-muted fw-normal">(optional)</span><input className="form-control" type="email" value={addForm.email} onChange={e => setAddForm(f => ({ ...f, email: e.target.value }))} /></label>
          <div className="small fw-semibold">Course interest
            <CoursePicker main={dash?.options?.mainCourses || []} value={addForm.course} ariaLabel="Course interest" onChange={v => setAddForm(f => ({ ...f, course: v }))} />
          </div>
          <label className="small fw-semibold">Source
            <select className="form-select" value={addForm.source} onChange={e => setAddForm(f => ({ ...f, source: e.target.value }))}>
              {['walkin', 'phone', 'referral', 'website', 'whatsapp', 'meta_form', 'google_ads', 'chatgpt_ads', 'other'].map(s => <option key={s} value={s}>{SOURCE_LABEL[s] || s}</option>)}
            </select>
          </label>
          <div className="d-flex justify-content-end gap-2 mt-2">
            <button className="btn btn-outline-secondary btn-sm" onClick={() => setAddOpen(false)}>Cancel</button>
            <button className="btn btn-primary btn-sm" onClick={saveNewLead} disabled={busy}>{busy ? 'Saving…' : 'Add lead'}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default LeadDashboard;
