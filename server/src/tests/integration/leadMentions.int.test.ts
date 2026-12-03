/**
 * Tags on a lead (2026-12-03): "@Kavitha please follow up".
 *   - tagging tells the person (bell/popup/alerts) and logs it on the lead
 *   - the tagged person can open that one lead though it is not theirs; other leads stay hidden
 *   - opening it marks the tag seen (once); replies tell the other side; done tells the tagger
 *   - no reply in 1 hour → one reminder; still open after 24 hours → the tagger is told once
 *   - non-staff and strangers cannot be tagged or act on a tag
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(240_000);

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Lead from '../../models/Lead';
import LeadMention from '../../models/LeadMention';
import { buildLeadScopeFilter } from '../../middleware/leadScope';
import {
  tell, createMentions, parseMentionIds, listForLead, markSeen, reply, markDone, runMentionReminders, taggablePeople, counts, MentionError,
} from '../../services/leadMentionService';

const told: { userId: string; stage: string; title: string; link: string }[] = [];
let tenantId = '';
let siva: any, kavitha: any, ravi: any, student: any;
let leadId = '';
let otherLeadId = '';

const req = (u: any, params: any = {}) => ({ tenantId, user: { id: String(u._id), role: u.role, tenantId }, params } as any);
const activities = async (id: string) => ((await Lead.findById(id).lean()) as any).activities.filter((a: any) => a.type === 'mention');

beforeAll(async () => {
  await startMongo();
  (tell as any).send = async (a: any) => { told.push({ userId: a.userId, stage: a.stage, title: a.title, link: a.link }); };
  const t = await Tenant.create({ name: 'Tag Institute', slug: 'tags', domain: 'tags.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const mk = (email: string, firstName: string, role: string, extra: any = {}) =>
    User.create({ tenantId, email, password: 'Passw0rd!xyz', firstName, lastName: 'T', role, ...extra } as any);
  siva = await mk('siva@example.com', 'Siva', 'TENANT_ADMIN');
  kavitha = await mk('kavitha@example.com', 'Kavitha', 'STAFF', { leadDataScope: 'OWN' });
  ravi = await mk('ravi@example.com', 'Ravi', 'STAFF', { leadDataScope: 'OWN' });
  student = await mk('stu@example.com', 'Stu', 'STUDENT');
  const lead = await Lead.collection.insertOne({ tenantId: new mongoose.Types.ObjectId(tenantId), name: 'Santhosh', phone: '919347945449', source: 'website', assignedTo: siva._id, createdBy: siva._id, activities: [], courseInterest: [], customFields: {}, createdAt: new Date(), updatedAt: new Date() } as any);
  leadId = String(lead.insertedId);
  const other = await Lead.collection.insertOne({ tenantId: new mongoose.Types.ObjectId(tenantId), name: 'Other', phone: '919100000009', source: 'website', assignedTo: siva._id, createdBy: siva._id, activities: [], courseInterest: [], customFields: {}, createdAt: new Date(), updatedAt: new Date() } as any);
  otherLeadId = String(other.insertedId);
});
afterAll(stopMongo);
beforeEach(() => { told.length = 0; });

it('parses ids from arrays, JSON strings and comma lists, and drops junk', () => {
  const a = new mongoose.Types.ObjectId().toString();
  const b = new mongoose.Types.ObjectId().toString();
  expect(parseMentionIds([a, a, 'x'])).toEqual([a]);
  expect(parseMentionIds(JSON.stringify([a, b]))).toEqual([a, b]);
  expect(parseMentionIds(`${a},${b}`)).toEqual([a, b]);
  expect(parseMentionIds({ $gt: '' })).toEqual([]);
});

it('only staff can be tagged', async () => {
  const names = (await taggablePeople(tenantId)).map((p) => p.name);
  expect(names).toEqual(expect.arrayContaining(['Kavitha T', 'Ravi T', 'Siva T']));
  expect(names).not.toContain('Stu T');
});

it('a tag tells Kavitha, logs it, and lets her open only that lead', async () => {
  // Before: Kavitha (own leads only) cannot open Siva's lead.
  const before = await buildLeadScopeFilter(req(kavitha, { leadId }));
  expect(await Lead.exists({ _id: leadId, ...before })).toBeNull();

  const n = await createMentions({ tenantId, leadId, fromUserId: String(siva._id), userIds: [String(kavitha._id), String(student._id), String(siva._id)], text: '@Kavitha T please follow up, he comes at 5.30 PM', source: 'stage_change' });
  expect(n).toBe(1); // the student and Siva himself are not tagged
  expect(told).toEqual([expect.objectContaining({ userId: String(kavitha._id), stage: 'mention', link: `/leads/${leadId}#tags` })]);
  expect(told[0].title).toContain('Siva T tagged you on Santhosh');
  const acts = await activities(leadId);
  expect(acts[acts.length - 1].description).toContain('Tagged Kavitha T: @Kavitha T please follow up');

  const after = await buildLeadScopeFilter(req(kavitha, { leadId }));
  expect(await Lead.exists({ _id: leadId, ...after })).not.toBeNull();
  // Only that lead: another of Siva's leads stays hidden, and lists are unchanged.
  const other = await buildLeadScopeFilter(req(kavitha, { leadId: otherLeadId }));
  expect(await Lead.exists({ _id: otherLeadId, ...other })).toBeNull();
  expect(await buildLeadScopeFilter(req(kavitha))).toEqual({ assignedTo: kavitha._id });
  expect(await counts(tenantId, String(kavitha._id))).toEqual({ toMe: 1, fromMe: 0 });
});

it('opening marks it seen once; replies and done tell the other side', async () => {
  const [tag] = await listForLead(tenantId, leadId);
  expect(tag.seenAt).toBeNull();
  expect(await markSeen(tenantId, leadId, String(siva._id))).toBe(0); // the tagger opening is not "seen"
  expect(await markSeen(tenantId, leadId, String(kavitha._id))).toBe(1);
  expect(await markSeen(tenantId, leadId, String(kavitha._id))).toBe(0);

  const r1 = await reply(tenantId, tag._id, String(kavitha._id), 'Called him, he confirmed 5.30', false);
  expect(r1.replies).toHaveLength(1);
  expect(told.pop()).toEqual(expect.objectContaining({ userId: String(siva._id), stage: 'mention_reply' }));

  // Ravi is neither side and not an admin.
  await expect(reply(tenantId, tag._id, String(ravi._id), 'hi', false)).rejects.toBeInstanceOf(MentionError);
  await expect(markDone(tenantId, tag._id, String(ravi._id), '', false)).rejects.toBeInstanceOf(MentionError);

  const d = await markDone(tenantId, tag._id, String(kavitha._id), 'Visit booked', false);
  expect(d.status).toBe('done');
  expect(d.doneNote).toBe('Visit booked');
  expect(told.pop()).toEqual(expect.objectContaining({ userId: String(siva._id), stage: 'mention_done' }));
  // Done twice changes nothing and tells no one.
  await markDone(tenantId, tag._id, String(kavitha._id), 'again', false);
  expect(told).toHaveLength(0);

  const kinds = (await activities(leadId)).map((a: any) => a.metadata.mention);
  expect(kinds).toEqual(['tagged', 'seen', 'replied', 'done']);
});

it('reminds after 1 hour without a reply, and tells the tagger after 24 hours', async () => {
  await createMentions({ tenantId, leadId, fromUserId: String(siva._id), userIds: [String(ravi._id)], text: '@Ravi T call him back', source: 'note' });
  told.length = 0;
  const tag = await LeadMention.findOne({ toUser: ravi._id });
  const t0 = tag!.createdAt.getTime();

  expect(await runMentionReminders(new Date(t0 + 30 * 60_000))).toEqual({ remind: 0, escalate: 0 });
  expect(await runMentionReminders(new Date(t0 + 61 * 60_000))).toEqual({ remind: 1, escalate: 0 });
  expect(told.pop()).toEqual(expect.objectContaining({ userId: String(ravi._id), stage: 'mention_remind' }));
  expect(await runMentionReminders(new Date(t0 + 2 * 3600_000))).toEqual({ remind: 0, escalate: 0 }); // once only

  expect(await runMentionReminders(new Date(t0 + 25 * 3600_000))).toEqual({ remind: 0, escalate: 1 });
  expect(told.pop()).toEqual(expect.objectContaining({ userId: String(siva._id), stage: 'mention_open' }));
  expect(await runMentionReminders(new Date(t0 + 26 * 3600_000))).toEqual({ remind: 0, escalate: 0 });
});

it('a reply from the tagged person stops the 1-hour reminder', async () => {
  await createMentions({ tenantId, leadId: otherLeadId, fromUserId: String(siva._id), userIds: [String(kavitha._id)], text: '@Kavitha T check this one', source: 'note' });
  const tag = await LeadMention.findOne({ leadId: otherLeadId });
  await reply(tenantId, String(tag!._id), String(kavitha._id), 'On it', false);
  const r = await runMentionReminders(new Date(tag!.createdAt.getTime() + 61 * 60_000));
  expect(r.remind).toBe(0);
});
