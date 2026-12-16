/**
 * "A lead replied on WhatsApp" (2026-12-16): the lead's owner is told what the lead wrote and which
 * of our messages it answered; later messages fold into the same bell; bot chats ring once; the
 * switch on Lead Alerts brings back the old inbox bell. Real MongoDB, real inbound path.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);

import Notification from '../../models/Notification';
import WhatsAppThread from '../../models/WhatsAppThread';
import { LeadAlertSetting, LeadAlertLog } from '../../models/LeadAlert';
import { recordInbound, recordOutbound } from '../../services/whatsAppChatStore';

const T = new mongoose.Types.ObjectId();
const TID = String(T);
const col = (n: string) => mongoose.connection.db!.collection(n);
const MIN = 60_000;
let U1: mongoose.Types.ObjectId, U2: mongoose.Types.ObjectId, LEAD: mongoose.Types.ObjectId;
const PHONE = '919000000001';
let seq = 0;

const inbound = (text: string, extra: any = {}) => recordInbound(TID, {
  from: PHONE, id: `wamid.IN${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text }, ...extra,
}, 'Geetha', 'token');
const bells = (userId: any) => Notification.find({ tenantId: T, userId }).sort({ createdAt: 1 }).lean();
const backdate = (ms: number) => WhatsAppThread.updateOne({ tenantId: T, phone: PHONE }, { $set: { 'leadReply.at': new Date(Date.now() - ms) } });

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  U1 = new mongoose.Types.ObjectId(); U2 = new mongoose.Types.ObjectId(); LEAD = new mongoose.Types.ObjectId();
  await col('users').insertMany([
    { _id: U1, tenantId: T, firstName: 'Ravi', lastName: 'K', email: 'ravi@x.test', role: 'STAFF', isActive: true },
    { _id: U2, tenantId: T, firstName: 'Meena', lastName: 'S', email: 'meena@x.test', role: 'STAFF', isActive: true },
  ]);
  await col('leads').insertOne({ _id: LEAD, tenantId: T, name: 'Geetha', phone: '9000000001', source: 'facebook', assignedTo: U1, archivedAt: null });
});

it('tells the owner what the lead wrote and which message it answered; opens the lead', async () => {
  await recordOutbound(TID, PHONE, { kind: 'template', templateName: 'no_answer_1', body: 'We tried calling you', ok: true, wamid: 'wamid.OUT1', source: 'system' });
  await inbound('Yes, call me at 5');
  const [b]: any[] = await bells(U1);
  expect(b.title).toBe('💬 Geetha replied on WhatsApp');
  expect(b.body).toContain('"Yes, call me at 5"');
  expect(b.body).toMatch(/Replied to: template "no_answer_1" \(automatic message, /);
  expect(b.link).toBe(`/leads/${LEAD}`);
  expect(await bells(U2)).toHaveLength(0);
});

it('a swipe-reply names the exact message; a counsellor\'s message names the counsellor', async () => {
  await recordOutbound(TID, PHONE, { body: 'Is 4 pm fine for the demo?', ok: true, wamid: 'wamid.OLD', source: 'chat', sentBy: String(U2) });
  await recordOutbound(TID, PHONE, { kind: 'template', templateName: 'course_pdf', body: 'Here is the brochure', ok: true, wamid: 'wamid.NEW', source: 'system' });
  await inbound('Yes 4 is fine', { context: { id: 'wamid.OLD' } });
  const [b]: any[] = await bells(U1);
  expect(b.body).toMatch(/Replied to: "Is 4 pm fine for the demo\?" \(sent by Meena S, /);
});

it('more messages within 10 minutes fold into the same bell; later ones ring again', async () => {
  await recordOutbound(TID, PHONE, { kind: 'template', templateName: 'no_answer_1', body: 'x', ok: true, source: 'system' });
  await inbound('Hi');
  await inbound('Call tomorrow');
  await inbound('Morning is better');
  let list: any[] = await bells(U1);
  expect(list).toHaveLength(1);
  expect(list[0].title).toBe('💬 Geetha replied on WhatsApp');
  expect(list[0].body).toBe('3 messages · latest: "Morning is better"');
  await backdate(11 * MIN);
  await inbound('Are you there?');
  list = await bells(U1);
  expect(list).toHaveLength(2);
  expect(list[1].title).toBe('💬 Geetha replied on WhatsApp');
});

it('goes to the current owner after a reassign', async () => {
  await inbound('Hello');
  await col('leads').updateOne({ _id: LEAD }, { $set: { assignedTo: U2 } });
  await backdate(11 * MIN);
  await inbound('Hello again');
  expect(await bells(U1)).toHaveLength(1);
  const [b]: any[] = await bells(U2);
  expect(b.body).toContain('Hello again');
});

it('a bot chat rings on the first reply only (2 hours), a template does not count as one', async () => {
  await recordOutbound(TID, PHONE, { kind: 'interactive' as any, body: 'Call today or tomorrow?', ok: true, source: 'automation' });
  await inbound('Call tomorrow');
  await recordOutbound(TID, PHONE, { kind: 'interactive' as any, body: 'Pick a time', ok: true, source: 'automation' });
  await backdate(40 * MIN);
  await inbound('10 AM - 12 PM');
  const list: any[] = await bells(U1);
  expect(list).toHaveLength(1);
  expect(list[0].body).toBe('2 messages · latest: "10 AM - 12 PM"');
});

it('switched off on Lead Alerts: the old inbox bell; a chat that is not a lead: the old bell too', async () => {
  await LeadAlertSetting.create({ tenantId: T, replies: { on: false } });
  await inbound('Hi');
  const [b]: any[] = await bells(U1);
  expect(b.title).toBe('💬 WhatsApp from Geetha');
  expect(b.link).toBe(`/whatsapp-inbox?phone=${PHONE}`);

  await LeadAlertSetting.updateOne({ tenantId: T }, { $set: { 'replies.on': true } });
  await col('leads').updateOne({ _id: LEAD }, { $set: { archivedAt: new Date() } });
  await WhatsAppThread.updateOne({ tenantId: T, phone: PHONE }, { $set: { lastNotifiedAt: null } });
  await inbound('Anyone?');
  const m: any[] = await bells(U1);
  expect(m).toHaveLength(2);
  expect(m[1].title).toBe('💬 WhatsApp from Geetha');
});

it('with Lead Alerts on: push is tried, never email or WhatsApp', async () => {
  await LeadAlertSetting.create({ tenantId: T, enabled: true, channels: { sound: true, push: true, email: true, whatsapp: false } });
  await inbound('Hi');
  const logs: any[] = await LeadAlertLog.find({ tenantId: T, stage: 'reply' }).lean();
  expect(logs.map((l) => l.channel).sort()).toEqual(['inapp', 'push']);
  expect((await bells(U1))[0].title).toBe('💬 Geetha replied on WhatsApp');
});
