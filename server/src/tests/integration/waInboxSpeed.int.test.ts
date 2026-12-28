/**
 * WhatsApp inbox speed (2026-12-28). In production the inbox took up to 90 s and the database timed out:
 * every load linked up to 300 chats one by one, each with a "phone ends with" regex that read every lead.
 * Now phone lookups are exact (indexed), linking runs in the background, and a chat is never retried forever.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../realtime/whatsAppChatRealtime', () => ({ emitWaThread: jest.fn(), emitWaUser: jest.fn() }));

import WhatsAppThread from '../../models/WhatsAppThread';
import Lead from '../../models/Lead';
import User from '../../models/User';
import { linkThread, listInbox, relinkInBackground } from '../../services/whatsAppChatInbox';
import { phoneCandidates } from '../../utils/leadPhone';

const T = new mongoose.Types.ObjectId();
const ME = new mongoose.Types.ObjectId();
const tid = String(T);

beforeAll(async () => {
  await startMongo();
  await Promise.all([Lead.syncIndexes(), User.syncIndexes(), WhatsAppThread.syncIndexes()]);
});
afterAll(stopMongo);

const waitFor = async (fn: () => Promise<boolean>, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('timed out waiting');
};

it('phoneCandidates covers the saved forms of an Indian mobile', () => {
  const c = phoneCandidates('919876543210');
  for (const f of ['+919876543210', '9876543210', '919876543210', '09876543210']) expect(c).toContain(f);
  expect(phoneCandidates('')).toEqual([]);
});

it('links a chat to its lead (+91 form) and student (10-digit form) with exact matches', async () => {
  const lead: any = await Lead.create({ tenantId: T, name: 'Ravi Lead', phone: '9876543210', email: 'ravi@x.test', source: 'whatsapp', createdBy: ME, stageId: new mongoose.Types.ObjectId() } as any);
  expect(lead.phone).toBe('+919876543210'); // the model saves one format
  const stu: any = await User.create({ tenantId: T, firstName: 'Ravi', lastName: 'S', email: 'ravi.s@x.test', password: 'x', role: 'STUDENT', phone: '9876543210' } as any);
  await WhatsAppThread.create({ tenantId: T, phone: '919876543210', lastMessageAt: new Date() } as any);

  await linkThread(tid, '919876543210');
  const t: any = await WhatsAppThread.findOne({ tenantId: T, phone: '919876543210' }).lean();
  expect(String(t.links.leadId)).toBe(String(lead._id));
  expect(t.links.leadName).toBe('Ravi Lead');
  expect(String(t.links.userId)).toBe(String(stu._id));
  expect(t.linkedAt).toBeTruthy();
});

it('the lead lookup uses the { tenantId, phone } index, not a collection scan', async () => {
  const plan: any = await Lead.find({ tenantId: T, phone: { $in: phoneCandidates('919876543210') } }).explain('queryPlanner');
  const text = JSON.stringify(plan);
  expect(text).toContain('IXSCAN');
  expect(text).toContain('tenantId_1_phone_1');
});

it('a number too short to link is marked as tried, so it is not retried on every load', async () => {
  await WhatsAppThread.create({ tenantId: T, phone: '12345', lastMessageAt: new Date() } as any);
  await linkThread(tid, '12345');
  const t: any = await WhatsAppThread.findOne({ tenantId: T, phone: '12345' }).lean();
  expect(t.linkedAt).toBeTruthy();
});

it('the inbox answers without waiting for old chats to be linked; they get linked in the background', async () => {
  const lead: any = await Lead.create({ tenantId: T, name: 'Sita Lead', phone: '+919811112222', email: 'sita@x.test', source: 'whatsapp', createdBy: ME, stageId: new mongoose.Types.ObjectId() } as any);
  await WhatsAppThread.create({ tenantId: T, phone: '919811112222', lastMessageAt: new Date(), lastInboundAt: new Date() } as any);

  const page = await listInbox(tid, String(ME), { filter: 'all' });
  expect(page.rows.map((r: any) => r.phone)).toContain('919811112222');

  await waitFor(async () => !!((await WhatsAppThread.findOne({ tenantId: T, phone: '919811112222' }).lean()) as any)?.linkedAt);
  const t: any = await WhatsAppThread.findOne({ tenantId: T, phone: '919811112222' }).lean();
  expect(String(t.links.leadId)).toBe(String(lead._id));

  // Next load shows the lead's name.
  const again = await listInbox(tid, String(ME), { filter: 'all' });
  expect(again.rows.find((r: any) => r.phone === '919811112222')?.name).toBe('Sita Lead');
});

it('only one background run per institute at a time', async () => {
  for (let i = 0; i < 5; i++) await WhatsAppThread.create({ tenantId: T, phone: `91900000000${i}`, lastMessageAt: new Date() } as any);
  const spy = jest.spyOn(WhatsAppThread, 'find');
  relinkInBackground(tid); relinkInBackground(tid); relinkInBackground(tid);
  const runs = spy.mock.calls.filter((c: any) => c[0]?.linkedAt?.$exists === false).length;
  spy.mockRestore();
  expect(runs).toBe(1);
  await waitFor(async () => (await WhatsAppThread.countDocuments({ tenantId: T, linkedAt: { $exists: false } })) === 0);
});
