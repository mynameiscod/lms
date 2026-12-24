/**
 * An old lead that fills a form again shows with today's new leads, tagged "Re-enquired"
 * (owner decision 2026-12-11): the Lead Dashboard list (dateField "enquired", sorted by the latest
 * enquiry), the Total tile ("12 new · 3 re-enquired"), the tabs, and the Live Dashboard feed. One lead,
 * never a second one; the funnel keeps counting it from its first enquiry.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, f = '') => f, getNum: (_k: string, f: number) => f, setMany: jest.fn(),
}));
jest.mock('../../middleware/leadScope', () => ({ buildLeadScopeFilter: async () => ({}), resolveLeadScope: async () => ({}) }));

import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import { leadDashboard } from '../../services/leadDashboardService';
import { liveSnapshot } from '../../services/leadLive';
import { getLeads } from '../../controllers/leadController';
import { recordReEnquiry, backfillLastEnquiryAt } from '../../services/leadReEnquiryService';
import { forgetComeback } from '../../services/leadComebackService';

const T = new mongoose.Types.ObjectId();
const ME = new mongoose.Types.ObjectId();
const DAY = 86_400_000;
let stage: any;

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  forgetComeback();
  stage = await LeadStage.create({ tenantId: T, name: 'Contacting', order: 0, color: '#000000', milestone: 'contacting' } as any);
});

const mk = (name: string, createdAt: Date, extra: any = {}) =>
  Lead.create({ tenantId: T, name, phone: String(Math.random()).slice(2, 12), stageId: stage._id, createdBy: ME, assignedTo: ME, courseInterest: [], createdAt, ...extra } as any);

const list = async (q: any) => {
  let body: any;
  const res: any = { status: () => res, json: (b: any) => { body = b; return res; } };
  await getLeads({ query: { limit: '50', ...q }, tenantId: String(T), user: { id: String(ME), role: 'TENANT_ADMIN' } } as any, res);
  return body?.data?.leads || [];
};

/** Three new leads in the last day; one 40-day-old lead that enquired again just now. */
async function seed() {
  const now = Date.now();
  await mk('new-1', new Date(now - 5 * 3600_000));
  await mk('new-2', new Date(now - 3 * 3600_000));
  await mk('new-3', new Date(now - 1 * 3600_000));
  const old = await mk('old-back', new Date(now - 40 * DAY));
  await mk('old-quiet', new Date(now - 30 * DAY));
  await recordReEnquiry(String(T), old._id, { channel: 'meta_form', campaignName: 'Career Foundation' });
  return old;
}

it('a new lead gets its enquiry date; a repeat enquiry moves it to now; old leads are filled once', async () => {
  const at = new Date(Date.now() - 2 * DAY);
  const l = await mk('x', at);
  expect((await Lead.findById(l._id).lean() as any).lastEnquiryAt.getTime()).toBe(at.getTime());
  await recordReEnquiry(String(T), l._id, { channel: 'website' });
  const after: any = await Lead.findById(l._id).lean();
  expect(Math.abs(after.lastEnquiryAt.getTime() - Date.now())).toBeLessThan(10_000);
  await Lead.collection.updateMany({}, { $unset: { lastEnquiryAt: 1 } });
  expect(await backfillLastEnquiryAt()).toBe(1);
  expect(((await Lead.findById(l._id).lean()) as any).lastEnquiryAt.getTime()).toBe(after.lastReEnquiryAt.getTime());
  expect(await backfillLastEnquiryAt()).toBe(0);
});

it('the list shows the returning lead with today\'s new ones, newest enquiry first', async () => {
  await seed();
  const from = new Date(Date.now() - DAY).toISOString(); const to = new Date().toISOString();
  const rows = await list({ dateFrom: from, dateTo: to, dateField: 'enquired', sort: 'lastEnquiryAt', dir: 'desc' });
  expect(rows.map((l: any) => l.name)).toEqual(['old-back', 'new-3', 'new-2', 'new-1']);
  expect(rows[0].reEnquiries[0]).toMatchObject({ channel: 'meta_form', campaignName: 'Career Foundation' });
  // "Lead created (new only)" keeps the old meaning.
  expect((await list({ dateFrom: from, dateTo: to, dateField: 'created' })).map((l: any) => l.name).sort()).toEqual(['new-1', 'new-2', 'new-3']);
  // "When it happened" with no step: came in or came back.
  expect((await list({ dateFrom: from, dateTo: to, dateField: 'auto' })).length).toBe(4);
  // A day long before: the old lead is there for its own first day, not for the return.
  const d40 = new Date(Date.now() - 40 * DAY);
  const old = await list({ dateFrom: new Date(d40.getTime() - 3600_000).toISOString(), dateTo: new Date(d40.getTime() + 3600_000).toISOString(), dateField: 'enquired' });
  expect(old.map((l: any) => l.name)).toEqual(['old-back']);
});

it('the Total tile and tabs count it beside the new leads, never inside the funnel', async () => {
  await seed();
  const d = await leadDashboard({ tenantId: String(T), scope: {}, userId: String(ME), from: new Date(Date.now() - DAY), to: new Date() });
  expect(d.tiles.total).toMatchObject({ count: 3, reEnquired: 1 });
  // "Leads created in these dates" (the default, 2026-12-24): only leads that came in, so tabs match the tile.
  expect(d.tabs).toMatchObject({ all: 3, mine: 3 });
  expect(d.funnel[0].count).toBe(3);
  // "Happened in these dates": the old lead that enquired again counts beside them.
  const act = await leadDashboard({ tenantId: String(T), scope: {}, userId: String(ME), from: new Date(Date.now() - DAY), to: new Date(), countBy: 'activity' });
  expect(act.tabs).toMatchObject({ all: 4, mine: 4 });
  // All time: everyone is already counted once.
  const all = await leadDashboard({ tenantId: String(T), scope: {}, userId: String(ME) });
  expect(all.tiles.total).toMatchObject({ count: 5, reEnquired: 0 });
});

it('the Live Dashboard feed shows it as it arrives, tagged, and counts it beside "new"', async () => {
  await seed();
  const s: any = await liveSnapshot(String(T), {}, { id: String(ME), personal: false }, new Date());
  const back = s.feed.find((f: any) => f.name === 'old-back');
  expect(back).toBeTruthy();
  expect(back.reEnquired).toMatchObject({ channel: 'meta_form', wasLost: false });
  expect(back.calledAt).toBeNull();
  expect(s.feed.find((f: any) => f.name === 'old-quiet')).toBeUndefined();
  expect(s.totals.reEnquired).toBe(1);
  expect(s.feed[0].name).toBe('old-back');
});
