/**
 * WhatsApp chats follow their lead's counsellor, and alerts go only to the right people (2026-12-29).
 *
 * In production a WhatsApp lead (created a moment after its first message, then given to Bhavani by
 * round robin) showed "Not in CRM / Nobody yet" in the inbox for hours, and its replies alerted every
 * counsellor. Real MongoDB, the real inbound path and the real Lead hooks.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../realtime/whatsAppChatRealtime', () => ({ emitWaThread: jest.fn(), emitWaUser: jest.fn(), userRoom: (id: string) => `wa_user_${id}` }));

import Notification from '../../models/Notification';
import WhatsAppThread from '../../models/WhatsAppThread';
import Lead from '../../models/Lead';
import Role from '../../models/Role';
import { SalesTeam } from '../../models/SalesTeam';
import { recordInbound, recordOutbound } from '../../services/whatsAppChatStore';
import { listInbox } from '../../services/whatsAppChatInbox';
import * as own from '../../services/waChatOwnership';
import { emitWaThread } from '../../realtime/whatsAppChatRealtime';

const T = new mongoose.Types.ObjectId();
const TID = String(T);
const col = (n: string) => mongoose.connection.db!.collection(n);
const MIN = 60_000;
const PHONE = '919581024257';
let ADMIN: mongoose.Types.ObjectId, MGR: mongoose.Types.ObjectId, BHAVANI: mongoose.Types.ObjectId, KAVITHA: mongoose.Types.ObjectId;
let seq = 0;

const inbound = (text: string, phone = PHONE) => recordInbound(TID, {
  from: phone, id: `wamid.IN${++seq}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text },
}, 'Sahasra', 'token');
const bells = (userId: any) => Notification.find({ tenantId: T, userId }).sort({ createdAt: 1 }).lean() as Promise<any[]>;
const thread = (phone = PHONE) => WhatsAppThread.findOne({ tenantId: T, phone }).lean() as Promise<any>;
const waitFor = async (fn: () => Promise<boolean>, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 40)); }
  throw new Error('timed out waiting');
};
const newLead = (extra: any = {}) => Lead.create({ tenantId: T, name: 'Sahasra Ashili', phone: '9581024257', source: 'whatsapp', createdBy: ADMIN, stageId: new mongoose.Types.ObjectId(), ...extra } as any);
const backdateWaiting = (ms: number, phone = PHONE) => WhatsAppThread.updateOne({ tenantId: T, phone }, { $set: { 'waiting.since': new Date(Date.now() - ms) } });

beforeAll(async () => { await startMongo(); await WhatsAppThread.syncIndexes(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  own._resetOwnershipCache();
  (emitWaThread as jest.Mock).mockClear();
  const role: any = await Role.create({ tenantId: T, name: 'Counsellor', permissions: ['chat_whatsapp', 'view_leads', 'manage_leads'] } as any);
  ADMIN = new mongoose.Types.ObjectId(); MGR = new mongoose.Types.ObjectId(); BHAVANI = new mongoose.Types.ObjectId(); KAVITHA = new mongoose.Types.ObjectId();
  await col('users').insertMany([
    { _id: ADMIN, tenantId: T, firstName: 'Siva', lastName: 'P', email: 'a@x.test', role: 'TENANT_ADMIN', isActive: true },
    { _id: MGR, tenantId: T, firstName: 'Ramanamma', lastName: 'B', email: 'm@x.test', role: 'STAFF', customRoleId: role._id, isActive: true },
    { _id: BHAVANI, tenantId: T, firstName: 'Bhavani', lastName: 'U', email: 'b@x.test', role: 'STAFF', customRoleId: role._id, isActive: true },
    { _id: KAVITHA, tenantId: T, firstName: 'Kavitha', lastName: 'Reddy', email: 'k@x.test', role: 'STAFF', customRoleId: role._id, isActive: true },
  ]);
  await SalesTeam.create({ tenantId: T, name: 'Hyd', managerId: MGR, memberIds: [BHAVANI, KAVITHA], active: true } as any);
});

describe('the chat follows the lead', () => {
  it('a lead created after the first message is tied to the chat at once, "waiting for a counsellor"', async () => {
    await inbound('Hi, I want details');
    expect((await thread()).links?.leadId).toBeUndefined();
    const lead: any = await newLead();
    await waitFor(async () => String((await thread()).links?.leadId || '') === String(lead._id));
    const page: any = await listInbox(TID, String(ADMIN), {});
    const row = page.rows.find((r: any) => r.phone === PHONE);
    expect(row.name).toBe('Sahasra Ashili');
    expect(row.assignedTo).toBeNull();
    expect(row.waitingForCounsellor).toBe(true);
  });

  it('when round robin gives the lead to someone, the inbox shows them and open inboxes are told', async () => {
    await inbound('Hi');
    const lead: any = await newLead();
    await waitFor(async () => !!(await thread()).links?.leadId);
    (emitWaThread as jest.Mock).mockClear();
    // The assignment engine's own write (services/leadAssignmentService.assignLead).
    await Lead.updateOne({ _id: lead._id, tenantId: T, assignedTo: null }, { $set: { assignedTo: BHAVANI, 'assignment.assignedTo': BHAVANI, 'assignment.assignedAt': new Date() } });
    await waitFor(async () => (emitWaThread as jest.Mock).mock.calls.some((c) => c[1]?.phone === PHONE && c[1]?.reason === 'assign'));
    const row = (await listInbox(TID, String(ADMIN), {})).rows.find((r: any) => r.phone === PHONE)!;
    expect(row.assignedTo?.name).toBe('Bhavani U');
    expect(row.waitingForCounsellor).toBe(false);
  });

  it('an unlinked chat looks for its lead on the next message, not 6 hours later', async () => {
    await inbound('first');
    // A lead written straight to the collection (no hook), as an older import would.
    const id = new mongoose.Types.ObjectId();
    await col('leads').insertOne({ _id: id, tenantId: T, name: 'Old Import', phone: '+919581024257', source: 'sheet', assignedTo: BHAVANI, archivedAt: null });
    await inbound('second');
    expect(String((await thread()).links?.leadId)).toBe(String(id));
  });
});

describe('who is alerted', () => {
  it('an owned chat alerts only its counsellor — not other counsellors, not admins', async () => {
    await newLead({ assignedTo: BHAVANI });
    await inbound('Call tomorrow');
    expect((await bells(BHAVANI)).map((b) => b.title)).toEqual(['💬 Sahasra Ashili replied on WhatsApp']);
    expect(await bells(KAVITHA)).toHaveLength(0);
    expect(await bells(MGR)).toHaveLength(0);
    expect(await bells(ADMIN)).toHaveLength(0);
  });

  it('nobody owns it: no one at once; after 2 minutes admins and the team manager, never counsellors', async () => {
    await inbound('Hello?', '919000000009');
    for (const u of [ADMIN, MGR, BHAVANI, KAVITHA]) expect(await bells(u)).toHaveLength(0);
    expect(await own.runUnownedChatAlerts()).toBe(0); // still inside the grace
    await backdateWaiting(3 * MIN, '919000000009');
    expect(await own.runUnownedChatAlerts()).toBe(1);
    expect((await bells(ADMIN))[0].title).toBe('💬 WhatsApp from Sahasra (no counsellor)');
    expect((await bells(MGR))[0].link).toBe('/whatsapp-inbox?phone=919000000009');
    expect(await bells(BHAVANI)).toHaveLength(0);
    expect(await bells(KAVITHA)).toHaveLength(0);
    expect(await own.runUnownedChatAlerts()).toBe(0); // once
  });

  it('the counsellor who then gets the lead is told what came in while it waited; nobody else', async () => {
    await inbound('Fee?');
    await inbound('Call tomorrow');
    const lead: any = await newLead();
    await waitFor(async () => !!(await thread()).links?.leadId);
    await Lead.updateOne({ _id: lead._id }, { $set: { assignedTo: BHAVANI, 'assignment.assignedTo': BHAVANI, 'assignment.assignedAt': new Date() } });
    await waitFor(async () => (await bells(BHAVANI)).length > 0);
    const [b] = await bells(BHAVANI);
    expect(b.title).toBe('💬 Sahasra Ashili wrote on WhatsApp before you got this lead');
    expect(b.body).toContain('2 messages · latest: "Call tomorrow"');
    expect(b.link).toBe(`/leads/${lead._id}`);
    expect((await thread()).waiting).toBeFalsy();
    for (const u of [ADMIN, MGR, KAVITHA]) expect(await bells(u)).toHaveLength(0);
    await own.runUnownedChatAlerts(new Date(Date.now() + 5 * MIN));
    expect(await bells(ADMIN)).toHaveLength(0);
  });

  it('a waiting chat that someone already answered is not raised', async () => {
    await inbound('Hi', '919000000008');
    await recordOutbound(TID, '919000000008', { body: 'Hello! How can we help?', ok: true, source: 'chat', sentBy: String(ADMIN) });
    await backdateWaiting(3 * MIN, '919000000008');
    await own.runUnownedChatAlerts();
    expect(await bells(MGR)).toHaveLength(0);
    expect((await thread('919000000008')).waiting).toBeFalsy();
  });

  it('a lead message unanswered for 15 minutes tells the counsellor\'s team manager, once', async () => {
    await newLead({ assignedTo: BHAVANI });
    await inbound('Is the demo today?');
    const at = new Date(Date.now() - 16 * MIN);
    await WhatsAppThread.updateOne({ tenantId: T, phone: PHONE }, { $set: { lastInboundAt: at } });
    expect(await own.runReplyEscalations()).toBe(1);
    const [m] = await bells(MGR);
    expect(m.title).toBe("⚠️ Bhavani U hasn't answered Sahasra Ashili on WhatsApp");
    expect(m.body).toMatch(/They wrote 16 minutes ago/);
    expect(await own.runReplyEscalations()).toBe(0);
    for (const u of [ADMIN, KAVITHA]) expect(await bells(u)).toHaveLength(0);
  });

  it('no escalation when the counsellor answered', async () => {
    await newLead({ assignedTo: BHAVANI });
    await inbound('Is the demo today?');
    await WhatsAppThread.updateOne({ tenantId: T, phone: PHONE }, { $set: { lastInboundAt: new Date(Date.now() - 16 * MIN), lastStaffReplyAt: new Date(Date.now() - 10 * MIN) } });
    expect(await own.runReplyEscalations()).toBe(0);
  });
});

describe('who sees which chats', () => {
  it('a counsellor sees only their own chats; admins and team managers see all', async () => {
    await newLead({ assignedTo: BHAVANI });
    await inbound('mine');
    await inbound('nobody owns this', '919000000007');
    const bhavani = await own.chatViewer(TID, { id: String(BHAVANI), role: 'STAFF', customRoleId: (await col('users').findOne({ _id: BHAVANI }))!.customRoleId });
    const kavitha = await own.chatViewer(TID, { id: String(KAVITHA), role: 'STAFF', customRoleId: (await col('users').findOne({ _id: KAVITHA }))!.customRoleId });
    const mgr = await own.chatViewer(TID, { id: String(MGR), role: 'STAFF', customRoleId: (await col('users').findOne({ _id: MGR }))!.customRoleId });
    const admin = await own.chatViewer(TID, { id: String(ADMIN), role: 'TENANT_ADMIN' });
    expect([bhavani.all, kavitha.all, mgr.all, admin.all]).toEqual([false, false, true, true]);

    const b = await listInbox(TID, String(BHAVANI), { seeAll: false });
    expect(b.rows.map((r: any) => r.phone)).toEqual([PHONE]);
    expect(b.counts.all).toBe(1);
    expect(b.seeAll).toBe(false);
    expect((await listInbox(TID, String(KAVITHA), { seeAll: false })).rows).toHaveLength(0);
    expect((await listInbox(TID, String(MGR), { seeAll: true })).rows).toHaveLength(2);

    await expect(own.assertCanOpenChat(TID, bhavani, PHONE)).resolves.toBeUndefined();
    await expect(own.assertCanOpenChat(TID, kavitha, PHONE)).rejects.toThrow('This chat belongs to another counsellor.');
    await expect(own.assertCanOpenChat(TID, bhavani, '919000000007')).rejects.toThrow(/no counsellor yet/);
    await expect(own.assertCanOpenChat(TID, mgr, '919000000007')).resolves.toBeUndefined();
  });

  it('a counsellor can open their own lead\'s chat even before it is tied to the lead', async () => {
    await inbound('hi');
    await col('leads').insertOne({ tenantId: T, name: 'Untied', phone: '+919581024257', source: 'sheet', assignedTo: BHAVANI, archivedAt: null });
    const v = { id: String(BHAVANI), all: false };
    await expect(own.assertCanOpenChat(TID, v, PHONE)).resolves.toBeUndefined();
  });
});
