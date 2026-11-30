/**
 * One Thinking Lab bank, draft writers and "Remove duplicates" (2026-11-30), against a real database.
 *
 * Staff given add_thinking_bank_questions / add_communication_questions write drafts only; approvers
 * publish. Remove duplicates keeps one copy of each question, moves lab-track days and demo plans onto
 * it, retires copies students were given and deletes the rest. The track library lists every live question.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';
import ThinkingQuestion from '../../models/ThinkingQuestion';
import DailyChallenge from '../../models/DailyChallenge';
import CommunicationChallenge from '../../models/CommunicationChallenge';
import CommunicationAttempt from '../../models/CommunicationAttempt';
import DemoPlan from '../../models/DemoPlan';
import Role from '../../models/Role';
import { LabTrack, LabTrackItem } from '../../models/LabTrack';
import { findBankDuplicates, removeBankDuplicates, findCommDuplicates, removeCommDuplicates } from '../../services/labDuplicates';
import { save as bankSave, meta as bankMeta } from '../../controllers/thinkingBankController';
import { createChallenge, updateChallenge } from '../../controllers/communicationController';
import { libraryFor } from '../../controllers/labTrackController';

jest.setTimeout(180_000);

const TENANT = new mongoose.Types.ObjectId();
const fakeRes = () => {
  const r: any = { statusCode: 200, body: null };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: any) => { r.body = b; return r; };
  return r;
};
const call = async (fn: any, req: any) => { const res = fakeRes(); await fn(req, res); return res; };
let n = 1;
const q = (over: any = {}) => ({
  number: n++, type: 'math', difficulty: 'easy', title: 'Train crossing a pole', statement: 'A train 120 m long crosses a pole in 6 seconds. Find its speed in m/s.',
  answerFormat: 'number', answer: '20', keySteps: ['speed = distance / time', '120 / 6', '20 m/s'], hints: ['Distance is the train length', 'Divide'],
  status: 'PUBLISHED', ...over,
});

/** A user whose permissions come from a custom role holding exactly `perms`. */
async function userWith(perms: string[], role = 'INSTRUCTOR') {
  const r: any = await Role.create({ name: `r${n++}`, tenantId: TENANT, permissions: perms } as any);
  return { id: String(new mongoose.Types.ObjectId()), role, tenantId: String(TENANT), customRoleId: r._id };
}

beforeAll(startMongo);
afterAll(stopMongo);
afterEach(clearCollections);

describe('Thinking Lab bank: duplicates', () => {
  it('keeps one, moves track days and demo plans, retires a used copy, deletes an unused one', async () => {
    const keep: any = await ThinkingQuestion.create(q({ timesServed: 5 }));
    const usedDup: any = await ThinkingQuestion.create(q({ title: 'Speed of a train (copy)', statement: '  a TRAIN 120 m long crosses a pole in 6 seconds; find its speed in m/s ' }));
    const freeDup: any = await ThinkingQuestion.create(q({ status: 'DRAFT' }));
    const other: any = await ThinkingQuestion.create(q({ statement: 'A different question entirely about two trains passing each other.' }));
    await DailyChallenge.create({ tenantId: String(TENANT), studentId: new mongoose.Types.ObjectId(), date: '2026-11-01', problemId: usedDup._id, contentKind: 'question', status: 'submitted' } as any);
    const t: any = await LabTrack.create({ tenantId: String(TENANT), name: 'T', lab: 'thinking', totalDays: 2, status: 'published' } as any);
    await LabTrackItem.create([
      { tenantId: String(TENANT), trackId: t._id, dayIndex: 1, position: 0, contentId: usedDup._id, contentKind: 'question' },
      { tenantId: String(TENANT), trackId: t._id, dayIndex: 2, position: 0, contentId: keep._id, contentKind: 'question' },
      { tenantId: String(TENANT), trackId: t._id, dayIndex: 2, position: 1, contentId: freeDup._id, contentKind: 'question' },
    ] as any);
    await DemoPlan.create({ name: 'Demo', years: { foundation: { thinkingIds: [String(freeDup._id), String(other._id)] } } } as any);

    const groups = await findBankDuplicates();
    expect(groups).toHaveLength(1);
    expect(groups[0].keep._id).toBe(String(keep._id));
    expect(groups[0].extras.map((x) => [x._id, x.action]).sort()).toEqual([[String(usedDup._id), 'retire'], [String(freeDup._id), 'delete']].sort());

    const out = await removeBankDuplicates();
    expect(out).toMatchObject({ groups: 1, deleted: 1, retired: 1 });
    expect((await ThinkingQuestion.findById(usedDup._id).lean() as any).status).toBe('RETIRED');
    expect(await ThinkingQuestion.exists({ _id: freeDup._id })).toBeNull();
    expect(await ThinkingQuestion.exists({ _id: other._id })).toBeTruthy();

    const items: any[] = await LabTrackItem.find({ trackId: t._id }).sort({ dayIndex: 1, position: 1 }).lean();
    expect(items.map((i) => [i.dayIndex, String(i.contentId)])).toEqual([[1, String(keep._id)], [2, String(keep._id)]]);
    const plan: any = await DemoPlan.findOne({}).lean();
    expect(plan.years.foundation.thinkingIds).toEqual([String(keep._id), String(other._id)]);
    expect(await findBankDuplicates()).toHaveLength(0);
  });
});

describe('Thinking Lab bank: draft writers', () => {
  it('a draft writer saves drafts only and cannot change a live question; an approver publishes', async () => {
    const writer = await userWith(['add_thinking_bank_questions']);
    const m = await call(bankMeta, { user: writer });
    expect(m.body.canApprove).toBe(false);

    const body = { type: 'math', title: 'New one', statement: 'Ravi has 2 pens and buys 2 more. How many pens does he have now?', explanation: 'He had 2 and added 2, so 2 + 2 = 4 pens.', difficulty: 'easy', answerFormat: 'number', answer: '4', keySteps: ['Start with 2 pens', 'Add the 2 bought', '2 + 2 = 4'], hints: ['Add them', 'Two and two'], status: 'PUBLISHED' };
    const made = await call(bankSave, { user: writer, params: {}, body });
    expect(made.statusCode).toBe(200);
    expect(made.body.question.status).toBe('DRAFT');

    const live: any = await ThinkingQuestion.create(q());
    const refused = await call(bankSave, { user: writer, params: { id: String(live._id) }, body: { ...body, title: 'Changed' } });
    expect(refused.statusCode).toBe(403);

    const approver = await userWith(['manage_thinking_bank']);
    const pub = await call(bankSave, { user: approver, params: { id: made.body.question.id }, body });
    expect(pub.body.problems || []).toEqual([]);
    expect(pub.body.question.status).toBe('PUBLISHED');
  });
});

describe('Communication Lab: drafts and duplicates', () => {
  it('a draft writer adds switched-off challenges for review; a manager switching one on approves it', async () => {
    const writer = await userWith(['add_communication_questions']);
    const made = await call(createChallenge, { user: writer, tenantId: String(TENANT), body: { title: 'Why this company?', challengeType: 'hr_questions', active: true } });
    expect(made.statusCode).toBe(201);
    expect(made.body.challenge).toMatchObject({ active: false, pendingReview: true, challengeType: 'hr_questions' });

    const stillOff = await call(updateChallenge, { user: writer, tenantId: String(TENANT), params: { id: String(made.body.challenge._id) }, body: { active: true, title: 'Why this company? (v2)' } });
    expect(stillOff.body.challenge).toMatchObject({ active: false, title: 'Why this company? (v2)' });

    const manager = await userWith(['manage_communication_lab']);
    const on = await call(updateChallenge, { user: manager, tenantId: String(TENANT), params: { id: String(made.body.challenge._id) }, body: { active: true } });
    expect(on.body.challenge).toMatchObject({ active: true, pendingReview: false });

    const locked = await call(updateChallenge, { user: writer, tenantId: String(TENANT), params: { id: String(made.body.challenge._id) }, body: { title: 'x' } });
    expect(locked.statusCode).toBe(403);
  });

  it('removes duplicate challenges, keeping attempted copies switched off', async () => {
    const base = { tenantId: TENANT, title: 'Explain an API', description: 'Explain what an API is.', challengeType: 'technical_explanation', active: true };
    const a: any = await CommunicationChallenge.create({ ...base, sequenceNumber: 1 } as any);
    const b: any = await CommunicationChallenge.create({ ...base, title: 'explain an  API!', sequenceNumber: 2 } as any);
    const c: any = await CommunicationChallenge.create({ ...base, sequenceNumber: 3, active: false } as any);
    await CommunicationAttempt.create({ tenantId: TENANT, studentId: new mongoose.Types.ObjectId(), challengeId: b._id, practiceDate: '2026-11-02', status: 'completed' } as any);

    const groups = await findCommDuplicates(String(TENANT));
    expect(groups).toHaveLength(1);
    expect(groups[0].keep._id).toBe(String(b._id)); // active and attempted
    const out = await removeCommDuplicates(String(TENANT));
    expect(out).toMatchObject({ groups: 1, deleted: 2, retired: 0 });
    expect(await CommunicationChallenge.countDocuments({})).toBe(1);
    expect(a).toBeTruthy(); expect(c).toBeTruthy();
  });
});

describe('Track library', () => {
  it('lists every published bank question, and only live communication challenges', async () => {
    await ThinkingQuestion.insertMany(Array.from({ length: 450 }, (_, i) => q({ title: `Q${i}`, statement: `Unique statement number ${i} for the library test.` })));
    await ThinkingQuestion.create(q({ title: 'Draft one', statement: 'A draft that must not show in the library at all.', status: 'DRAFT' }));
    const res = await call(libraryFor, { query: { lab: 'thinking' }, user: { tenantId: String(TENANT) } });
    expect(res.body.data).toHaveLength(450);

    await CommunicationChallenge.create([
      { tenantId: TENANT, title: 'Live', challengeType: 'presentation', active: true, sequenceNumber: 1 },
      { tenantId: TENANT, title: 'For review', challengeType: 'presentation', active: false, pendingReview: true, sequenceNumber: 2 },
      { tenantId: TENANT, title: 'Self intro', challengeType: 'self_introduction', active: true, sequenceNumber: 3 },
    ] as any);
    const comm = await call(libraryFor, { query: { lab: 'communication', type: 'presentation' }, user: { tenantId: String(TENANT) } });
    expect(comm.body.data.map((x: any) => x.title)).toEqual(['Live']);
  });
});
