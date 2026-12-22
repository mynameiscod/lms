/**
 * Lead Dashboard: every number on the board (tab counts, Total Leads, the step tiles) is counted by
 * POST /leads/counts with the list's own filter, so for any filter it equals the list's total
 * (2026-12-22). The dashboard's charts follow the filter row too (`narrow`).
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, f = '') => f, getNum: (_k: string, f: number) => f, setMany: jest.fn(),
}));
jest.mock('../../middleware/leadScope', () => ({ buildLeadScopeFilter: async () => ({}), resolveLeadScope: async () => ({}) }));

import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import { getLeads, getLeadCounts, plainListParams, resolveLeadListFilter } from '../../controllers/leadController';
import { leadDashboard } from '../../services/leadDashboardService';

const T = new mongoose.Types.ObjectId();
const ME = new mongoose.Types.ObjectId();
const KAVITHA = new mongoose.Types.ObjectId();
const DAY = 86_400_000;
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => { req.user = { id: String(ME), role: 'TENANT_ADMIN', tenantId: String(T) }; req.userId = String(ME); req.tenantId = String(T); next(); });
app.get('/leads', getLeads as any);
app.post('/leads/counts', getLeadCounts as any);

const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const now = Date.now();
const FROM = istDay(new Date(now - 10 * DAY));
const TO = istDay(new Date(now));

beforeAll(async () => {
  await startMongo();
  const open = await LeadStage.create({ tenantId: T, name: 'Contacting', order: 0, color: '#000000', milestone: 'contacting' } as any);
  const lost = await LeadStage.create({ tenantId: T, name: 'Lost', order: 1, color: '#000000', milestone: 'lost' } as any);
  const nurture = await LeadStage.create({ tenantId: T, name: 'Nurture', order: 2, color: '#000000', milestone: 'nurture' } as any);
  const at = (daysAgo: number) => new Date(now - daysAgo * DAY);
  let n = 0;
  const mk = (extra: any) => Lead.create({ tenantId: T, name: `Lead ${++n}`, phone: `9${String(1e8 + n)}`, stageId: open._id, createdBy: ME, courseInterest: ['Java Full Stack'], source: 'facebook', ...extra } as any);
  await mk({ createdAt: at(1), assignedTo: KAVITHA, milestones: { connectedAt: at(1), qualifiedAt: at(1) }, nextFollowUp: new Date(now - 3600_000) });
  await mk({ createdAt: at(2), assignedTo: KAVITHA, milestones: { connectedAt: at(2) }, nextFollowUp: new Date(now + 3 * DAY) });
  await mk({ createdAt: at(3), assignedTo: ME, source: 'website', courseInterest: ['Data Analytics'] });
  await mk({ createdAt: at(4), assignedTo: KAVITHA, stageId: lost._id, milestones: { connectedAt: at(4), lostAt: at(3) } });
  await mk({ createdAt: at(5), assignedTo: ME, stageId: nurture._id, source: 'whatsapp' });
  await mk({ createdAt: at(6), assignedTo: KAVITHA, priority: 'hot', milestones: { connectedAt: at(5), qualifiedAt: at(5), seatReservedAt: at(4) } });
  // An old lead (before the dates) that enquired again inside them: listed with the new ones.
  await mk({ createdAt: at(40), assignedTo: KAVITHA, reEnquiries: [{ at: at(1), source: 'facebook' }], milestones: { connectedAt: at(39) } });
  // Old, outside the dates, connected inside them (counts "by activity" only).
  await mk({ createdAt: at(60), assignedTo: ME, milestones: { connectedAt: at(2) }, nextFollowUp: new Date(now - 2 * DAY) });
  await mk({ createdAt: at(2), assignedTo: KAVITHA, archivedAt: at(1) }); // archived: never counted
});
afterAll(stopMongo);

/** The client's paramsFor(tab) (pages/LeadDashboard), for one filter set and count basis. */
function paramsFor(tab: string, f: Record<string, string>, countBy: 'created' | 'activity') {
  const p: any = { ...f };
  const period = { dateFrom: FROM, dateTo: TO, dateField: f.dateField || (countBy === 'activity' ? 'auto' : 'enquired') };
  switch (tab) {
    case 'mine': Object.assign(p, period, { assignedTo: String(ME) }); break;
    case 'dueToday': Object.assign(p, { followUp: 'today', openOnly: '1' }); break;
    case 'overdue': Object.assign(p, { followUp: 'overdue', openOnly: '1' }); break;
    case 'nurture': Object.assign(p, { milestone: 'nurture', stageId: undefined, reached: undefined }); break;
    case 'lost': Object.assign(p, period, { milestone: 'lost', stageId: undefined, reached: undefined, ...(!f.dateField && countBy === 'activity' ? { dateField: 'lost' } : {}) }); break;
    default: Object.assign(p, period);
  }
  Object.keys(p).forEach(k => p[k] === undefined && delete p[k]);
  return p;
}
const STEPS = ['connected', 'qualified', 'demoAttended', 'seatReserved', 'enrolled'];
const TABS = ['all', 'mine', 'dueToday', 'overdue', 'nurture', 'lost'];

const FILTER_SETS: Record<string, string>[] = [
  {},
  { assignedTo: String(KAVITHA) },
  { source: 'facebook' },
  { assignedTo: String(KAVITHA), source: 'facebook' },
  { course: 'Java' },
  { priority: 'hot' },
  { search: 'Lead 1' },
  { reached: 'connected' },
  { dateField: 'created' },
];

describe.each(['created', 'activity'] as const)('counting by %s', (countBy) => {
  it.each(FILTER_SETS.map(f => [JSON.stringify(f), f]))('every tab and tile equals its list total — filters %s', async (_l, f) => {
    const sets: Record<string, any> = {};
    TABS.forEach(t => { sets[t] = paramsFor(t, f as any, countBy); });
    STEPS.forEach(k => { sets[k] = paramsFor('all', { ...(f as any), reached: k }, countBy); });
    const r = await request(app).post('/leads/counts').send({ sets });
    expect(r.status).toBe(200);
    for (const [name, params] of Object.entries(sets)) {
      const list = await request(app).get('/leads').query({ ...params, limit: 500 });
      expect({ name, count: r.body.data.counts[name] }).toEqual({ name, count: list.body.data.total });
      expect(list.body.data.leads.length).toBe(list.body.data.total);
    }
  });
});

it('the numbers really change with the filters (not one count for everything)', async () => {
  const sets = { all: paramsFor('all', {}, 'created'), kavitha: paramsFor('all', { assignedTo: String(KAVITHA) }, 'created'), web: paramsFor('all', { source: 'website' }, 'created') };
  const r = await request(app).post('/leads/counts').send({ sets });
  // 6 new in the dates + 1 re-enquired; the archived one and the 60-day-old one are out.
  expect(r.body.data.counts).toEqual({ all: 7, kavitha: 5, web: 1 });
});

it('rejects a missing body, too many sets and operator values', async () => {
  expect((await request(app).post('/leads/counts').send({})).status).toBe(400);
  const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`s${i}`, {}]));
  expect((await request(app).post('/leads/counts').send({ sets: many })).status).toBe(400);
  // { stageId: { $ne: null } } must not turn into an operator: it is dropped, so the count is everything.
  const r = await request(app).post('/leads/counts').send({ sets: { a: { stageId: { $ne: null }, source: 'website' } } });
  expect(r.body.data.counts.a).toBe(1);
  expect(plainListParams({ a: 'x', b: 2, c: true, d: { $gt: 1 }, e: ['x'], _closedStageIds: 'y', $where: 'z' })).toEqual({ a: 'x', b: '2', c: 'true' });
});

it('the dashboard charts follow the filter row (narrow)', async () => {
  const req: any = { user: { id: String(ME), role: 'TENANT_ADMIN' }, tenantId: String(T) };
  const { filter: narrow } = await resolveLeadListFilter(req, { assignedTo: String(KAVITHA) }, {});
  const from = new Date(`${FROM}T00:00:00.000+05:30`); const to = new Date(`${TO}T23:59:59.999+05:30`);
  const all = await leadDashboard({ tenantId: String(T), scope: {}, userId: String(ME), from, to, countBy: 'created' });
  const mine = await leadDashboard({ tenantId: String(T), scope: {}, userId: String(ME), from, to, countBy: 'created', narrow });
  const sum = (d: any) => d.trend.points.reduce((a: number, p: any) => a + p.total, 0);
  expect(sum(all)).toBe(6);
  expect(sum(mine)).toBe(4);
  expect(mine.filtered).toBe(true);
  expect(all.filtered).toBe(false);
  expect(mine.tiles.total.count + mine.tiles.total.reEnquired).toBe(5);
});
