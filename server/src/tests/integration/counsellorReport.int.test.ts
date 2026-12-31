/**
 * Counsellor Report (2026-12-31): every counsellor's new / old leads, called / connected / not reached,
 * notes, lost reasons, and every probable — for a date range or all time. No teams involved.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';
import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadProbable from '../../models/LeadProbable';
import WhatsAppChatMessage from '../../models/WhatsAppChatMessage';
import WhatsAppThread from '../../models/WhatsAppThread';
import * as rep from '../../services/counsellorReportService';
import { istDay, istRange } from '../../utils/istTime';

jest.setTimeout(240_000);
const tid = new mongoose.Types.ObjectId();
const db = () => mongoose.connection.db!;
const A = new mongoose.Types.ObjectId();
const B = new mongoose.Types.ObjectId();
const today = istDay();
const { start, end } = istRange(today, today);
const at = (h: number) => new Date(start.getTime() + h * 3600_000);
const daysAgo = (n: number) => new Date(start.getTime() - n * 86_400_000 + 10 * 3600_000);
const TODAY = { tenantId: String(tid), from: start, to: end };
const ALL = { tenantId: String(tid) };
const names = (r: any) => r.rows.map((x: any) => x.name).sort();

describe('Counsellor Report', () => {
  let sNew: any, sConn: any, sLost: any, sEnr: any;
  const act = (type: string, by: any, when: Date, extra: any = {}) => ({ _id: new mongoose.Types.ObjectId(), type, description: `${type} entry`, createdBy: by, createdAt: when, ...extra });
  const lead = (name: string, owner: any, createdAt: Date, extra: any = {}) => db().collection('leads').insertOne({
    tenantId: tid, name, phone: `9${Math.floor(Math.random() * 1e9)}`, source: 'meta_form', courseInterest: ['Java Full Stack with AI'],
    assignedTo: owner, assignment: { assignedTo: owner, assignedAt: createdAt }, stageId: sNew._id, archivedAt: null, createdAt, updatedAt: createdAt, activities: [], ...extra,
  });

  beforeAll(async () => {
    await startMongo();
    await db().collection('users').insertMany([
      { _id: A, tenantId: tid, role: 'STAFF', firstName: 'Anu', lastName: 'K', email: 'anu@x.in', isActive: true },
      { _id: B, tenantId: tid, role: 'STAFF', firstName: 'Bala', lastName: 'R', email: 'bala@x.in', isActive: true },
    ]);
    sNew = await LeadStage.create({ tenantId: tid, name: 'New', color: '#00f', order: 1, milestone: 'new' } as any);
    sConn = await LeadStage.create({ tenantId: tid, name: 'Connected', color: '#0a0', order: 2, milestone: 'connected' } as any);
    sLost = await LeadStage.create({ tenantId: tid, name: 'Lost', color: '#f00', order: 3, milestone: 'lost' } as any);
    sEnr = await LeadStage.create({ tenantId: tid, name: 'Enrolled', color: '#090', order: 4, milestone: 'enrolled' } as any);

    // Anu
    await lead('Asha', A, at(9), { stageId: sConn._id, milestones: { connectedAt: at(10) }, activities: [
      act('call', A, at(10), { description: 'Call started (dialler opened). Outcome not recorded yet.', metadata: { dialed: true } }),
      act('call', A, at(10.05), { description: 'Wants weekend batch, will pay on 5th', callOutcome: 'connected' }),
      act('note', A, at(11), { description: 'Sent the brochure, father will call back' }),
    ] });
    await lead('Bhanu', A, at(9.5), { activities: [act('call', A, at(12), { description: 'Call: Not answered', callOutcome: 'not_answered' })] });
    await lead('Chitra', A, at(13));
    await lead('Deepa', A, daysAgo(10), { activities: [act('whatsapp', A, at(14)), act('call', A, daysAgo(9), { callOutcome: 'connected' })] });
    await lead('Esha', A, daysAgo(10), { activities: [act('call', A, daysAgo(9), { callOutcome: 'connected' })] }); // not worked today
    // Bala
    await lead('Farah', B, at(8), { stageId: sLost._id, lostAt: at(15), lostReason: 'Fee too high', lostReasonCategory: 'financial', lostReasonDetail: 'Wants EMI',
      assignment: { assignedTo: B, assignedAt: at(11) } }); // reassigned to Bala 3 hours after it came in
    await lead('Gita', B, daysAgo(5), { stageId: sLost._id, lostAt: daysAgo(5), lostReason: 'Wrong number' });
    await lead('Hari', B, at(9), { activities: [act('call', B, at(9.2), { description: '📞 AI call by Jyothi — no answer', metadata: { automation: true }, callOutcome: 'not_answered' })] });
    await lead('Indu', B, daysAgo(20), { stageId: sEnr._id, milestones: { enrolledAt: daysAgo(1) } });
    await lead('Zed', B, at(9), { archivedAt: new Date() }); // archived: never counted

    const leads: any[] = await Lead.find({ tenantId: tid }).select('name').lean();
    const id = (n: string) => leads.find((l) => l.name === n)._id;
    await db().collection('leadprobables').insertMany([
      { tenantId: tid, leadId: id('Asha'), batchId: new mongoose.Types.ObjectId(), batchName: 'Java · Weekday', batchStart: daysAgo(-7), chance: 'high', note: 'salary on 1st', markedBy: A, markedByName: 'Anu K', createdAt: at(11), updatedAt: at(11) },
      { tenantId: tid, leadId: id('Indu'), batchId: new mongoose.Types.ObjectId(), batchName: 'Python', batchStart: daysAgo(-3), chance: 'medium', markedBy: B, markedByName: 'Bala R', createdAt: daysAgo(4), updatedAt: daysAgo(4) },
    ]);
  });
  afterAll(stopMongo);

  it('today: tiles and one row per counsellor', async () => {
    const r: any = await rep.counsellorReport(TODAY);
    expect(r.range.allTime).toBe(false);
    expect(r.totals).toMatchObject({ new: 5, called: 2, connected: 1, notReached: 1, notCalled: 3, old: 1, lost: 1, probables: 1, probablesHigh: 1, joined: 0 });
    const anu = r.counsellors.find((c: any) => c.name === 'Anu K');
    const bala = r.counsellors.find((c: any) => c.name === 'Bala R');
    expect(anu).toMatchObject({ new: 3, called: 2, connected: 1, connectedPct: 33.3, notReached: 1, notCalled: 1, old: 1, lost: 0, probables: 1 });
    expect(bala).toMatchObject({ new: 2, called: 0, connected: 0, notCalled: 2, old: 0, lost: 1, probables: 0 }); // the AI call is not Bala's call
    expect(r.lostReasons).toEqual([{ key: 'fee', label: "Fee / can't afford", count: 1 }]);
    expect(r.batches).toEqual([expect.objectContaining({ name: 'Java · Weekday', count: 1, high: 1 })]);
    expect(r.options.counsellors.map((c: any) => c.name)).toEqual(['Anu K', 'Bala R']);
    expect(r.options.sources).toEqual(['meta_form']);
  });

  it('the leads behind each number, with notes and lost reason', async () => {
    expect(names(await rep.counsellorLeads({ ...TODAY, kind: 'new' }))).toEqual(['Asha', 'Bhanu', 'Chitra', 'Farah', 'Hari']);
    expect(names(await rep.counsellorLeads({ ...TODAY, kind: 'notCalled' }))).toEqual(['Chitra', 'Farah', 'Hari']);
    expect(names(await rep.counsellorLeads({ ...TODAY, kind: 'notReached' }))).toEqual(['Bhanu']);
    expect(names(await rep.counsellorLeads({ ...TODAY, kind: 'old' }))).toEqual(['Deepa']);
    expect(names(await rep.counsellorLeads({ ...TODAY, kind: 'new', ownerId: String(B) }))).toEqual(['Farah', 'Hari']);

    const [asha]: any[] = (await rep.counsellorLeads({ ...TODAY, kind: 'connected' })).rows;
    expect(asha).toMatchObject({ name: 'Asha', owner: 'Anu K', calls: 1, connected: true, stage: { name: 'Connected' }, lastCall: { outcome: 'connected' }, reassigned: false });
    // The remark typed on the call and the note, newest first; the dialler entry is not a note.
    expect(asha.notes.map((n: any) => n.text)).toEqual(['Sent the brochure, father will call back', 'Wants weekend batch, will pay on 5th']);
    expect(asha.notes[0].byName).toBe('Anu K');
    const [bhanu]: any[] = (await rep.counsellorLeads({ ...TODAY, kind: 'notReached' })).rows;
    expect(bhanu.notes).toEqual([]); // "Call: Not answered" is just the label

    const [farah]: any[] = (await rep.counsellorLeads({ ...TODAY, kind: 'lost' })).rows;
    expect(farah).toMatchObject({ name: 'Farah', reassigned: true, lost: { reason: 'Fee too high', detail: 'Wants EMI', group: "Fee / can't afford", groupKey: 'fee' } });
    expect((await rep.counsellorLeads({ ...TODAY, kind: 'lost', lossGroup: 'joined' })).total).toBe(0);
  });

  it('all time: every lead is new, every lost lead and every probable', async () => {
    const r: any = await rep.counsellorReport(ALL);
    expect(r.range.allTime).toBe(true);
    expect(r.totals).toMatchObject({ new: 9, old: 0, lost: 2, probables: 2, joined: 1 });
    expect(r.lostReasons.map((g: any) => g.key).sort()).toEqual(['fee', 'unreachable_wrong']);
    expect(r.batches.map((b: any) => b.name)).toEqual(['Python', 'Java · Weekday']); // soonest batch first
    const p: any = await rep.counsellorLeads({ ...ALL, kind: 'probables' });
    expect(p.rows.map((x: any) => [x.name, x.joined])).toEqual([['Indu', true], ['Asha', false]]);
    expect(p.rows[1]).toMatchObject({ owner: 'Anu K', batchName: 'Java · Weekday', chance: 'high', note: 'salary on 1st', markedBy: 'Anu K' });
    expect((await rep.counsellorLeads({ ...ALL, kind: 'probables', chance: 'high' })).total).toBe(1);
  });

  it('filters: counsellor, course and source', async () => {
    expect((await rep.counsellorReport({ ...TODAY, userId: String(A) })).counsellors.map((c: any) => c.name)).toEqual(['Anu K']);
    await Lead.updateOne({ tenantId: tid, name: 'Chitra' }, { $set: { courseInterest: ['Data Science with AI'], source: 'website' } });
    expect((await rep.counsellorReport({ ...TODAY, course: 'data science with ai' })).totals.new).toBe(1);
    expect((await rep.counsellorReport({ ...TODAY, source: 'website' })).totals.new).toBe(1);
    expect(await LeadProbable.countDocuments({ tenantId: tid })).toBe(2);
  });
  it('WhatsApp replies (leads, not messages) and follow-ups due today / overdue', async () => {
    const L: any = Object.fromEntries((await Lead.find({ tenantId: tid }).select('name phone').lean()).map((l: any) => [l.name, l]));
    const wa = (l: any) => `91${String(l.phone).replace(/\D/g, '').slice(-10)}`;
    const msg = (phone: string, direction: 'in' | 'out', when: Date, body = 'hi') => ({ tenantId: tid, phone, direction, kind: 'text', body, status: 'received', source: 'chat', createdAt: when });
    await WhatsAppChatMessage.collection.insertMany([
      msg(wa(L.Asha), 'in', at(10), 'Is weekend batch available?'), msg(wa(L.Asha), 'in', at(10.1), 'What is the fee?'), // 2 messages, 1 lead
      msg(wa(L.Deepa), 'in', at(12), 'Call me after 6'),           // old lead, chat not linked: found by number
      msg(wa(L.Bhanu), 'in', daysAgo(3), 'ok'),                     // not today
      msg('919999999999', 'in', at(11), 'who is this'),             // not a lead
      msg(wa(L.Chitra), 'out', at(11), 'Hello from CodeBegun'),     // ours, not a reply
    ]);
    await WhatsAppThread.collection.insertMany([
      { tenantId: tid, phone: wa(L.Asha), links: { leadId: L.Asha._id }, lastStaffReplyAt: at(10.5), unreadCount: 0 }, // answered
      { tenantId: tid, phone: wa(L.Deepa), unreadCount: 1 },                                                        // not answered
    ]);
    const set = (name: string, v: any) => Lead.updateOne({ tenantId: tid, name }, { $set: v });
    await set('Bhanu', { nextFollowUp: at(18) });                    // Anu, due today
    await set('Chitra', { nextFollowUp: daysAgo(1) });               // Anu, overdue
    await set('Hari', { nextFollowUp: daysAgo(2) });                 // Bala, overdue
    await set('Farah', { nextFollowUp: daysAgo(1) });                // lost: not counted
    await set('Indu', { nextFollowUp: daysAgo(1) });                 // enrolled: not counted
    await set('Esha', { nextFollowUp: daysAgo(-1) });                // tomorrow: neither

    const r: any = await rep.counsellorReport(TODAY);
    expect(r.totals).toMatchObject({ waReplied: 2, waUnanswered: 1, dueToday: 1, overdue: 2 });
    expect(r.counsellors.find((c: any) => c.name === 'Anu K')).toMatchObject({ waReplied: 2, waUnanswered: 1, dueToday: 1, overdue: 1 });
    expect(r.counsellors.find((c: any) => c.name === 'Bala R')).toMatchObject({ waReplied: 0, dueToday: 0, overdue: 1 });

    const w: any = await rep.counsellorLeads({ ...TODAY, kind: 'waReplied' });
    expect(w.rows.map((x: any) => [x.name, x.wa.messages, x.wa.answered])).toEqual([['Deepa', 1, false], ['Asha', 2, true]]); // not answered first
    expect(w.rows[1].wa.lastText).toBe('What is the fee?');
    expect((await rep.counsellorReport(ALL)).totals.waReplied).toBe(3);

    expect(names(await rep.counsellorLeads({ ...TODAY, kind: 'dueToday' }))).toEqual(['Bhanu']);
    expect(names(await rep.counsellorLeads({ ...TODAY, kind: 'overdue' }))).toEqual(['Chitra', 'Hari']);
    const [hari]: any[] = (await rep.counsellorLeads({ ...TODAY, kind: 'overdue', ownerId: String(B) })).rows;
    expect(hari).toMatchObject({ name: 'Hari', owner: 'Bala R' });
    expect(new Date(hari.followUpAt).getTime()).toBe(daysAgo(2).getTime());
    // Follow-ups are "now": the same whatever dates are picked.
    expect((await rep.counsellorReport(ALL)).totals).toMatchObject({ dueToday: 1, overdue: 2 });
  });
});
