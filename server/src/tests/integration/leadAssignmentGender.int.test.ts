/**
 * Lead Assignment's gender preference (2026-12-08): a female lead goes to a free male counsellor
 * and a male lead to a free female counsellor; when none is free, or the name says nothing,
 * the normal rotation decides. Real database.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(180_000);
jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, fallback = '') => fallback,
  getNum: (_k: string, fallback: number) => fallback,
  setMany: jest.fn(),
}));

import Lead from '../../models/Lead';
import User from '../../models/User';
import Employee from '../../models/Employee';
import LeadAssignmentConfig from '../../models/LeadAssignmentConfig';
import { assignLead, saveAssignmentConfig, memberGenders } from '../../services/leadAssignmentService';

const T = new mongoose.Types.ObjectId();
const STAGE = new mongoose.Types.ObjectId();
const TID = String(T);
let M1 = '', M2 = '', F1 = '', F2 = '';

const mkUser = async (email: string) => String((await User.collection.insertOne({ tenantId: T, email, firstName: email.split('@')[0], role: 'TENANT_ADMIN', isActive: true } as any)).insertedId);
const lead = async (name: string, over: any = {}) => {
  const l: any = await Lead.create({ tenantId: T, name, phone: String(9000000000 + Math.floor(Math.random() * 99999999)), source: 'meta_form', courseInterest: [], stageId: STAGE, createdBy: M1, assignedTo: M1, ...over } as any);
  await Lead.updateOne({ _id: l._id }, { $set: { assignedTo: null, 'assignment.assignedTo': null } });
  return String(l._id);
};
const save = (input: any) => saveAssignmentConfig(TID, { rules: [], ...input }, M1);
const team = (over: Record<string, any> = {}) => [
  { userId: M1, gender: 'male', ...over[M1] }, { userId: F1, gender: 'female', ...over[F1] },
  { userId: M2, gender: 'male', ...over[M2] }, { userId: F2, gender: 'female', ...over[F2] },
];

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  M1 = await mkUser('ravi@x.in'); F1 = await mkUser('sita@x.in'); M2 = await mkUser('arjun@x.in'); F2 = await mkUser('kavya@x.in');
});

it('a new lead gets its gender guessed from the name; a renamed one is guessed again; one set by hand stays', async () => {
  const id = await lead('Bootla Manasa');
  let l: any = await Lead.findById(id);
  expect([l.gender, l.genderSource]).toEqual(['female', 'guessed']);
  l.name = 'Praveen Kumar'; await l.save();
  expect((await Lead.findById(id).lean() as any).gender).toBe('male');
  await Lead.updateOne({ _id: id }, { $set: { gender: 'female', genderSource: 'set' } });
  l = await Lead.findById(id); l.name = 'Ravi Teja'; await l.save();
  expect((await Lead.findById(id).lean() as any).gender).toBe('female');
});

it('off by default: plain round robin, whatever the names', async () => {
  await save({ mode: 'round_robin', members: team() });
  const got = [];
  for (const n of ['Manasa', 'Divya', 'Swathi', 'Keerthana']) got.push(await assignLead(TID, await lead(n)));
  expect(got).toEqual([M1, F1, M2, F2]);
});

it('opposite: female leads rotate between the men, male leads between the women, each group keeping its own place', async () => {
  await save({ mode: 'round_robin', genderPreference: 'opposite', members: team() });
  const got = [];
  for (const n of ['Manasa', 'Praveen', 'Divya', 'Suresh', 'Swathi', 'Nikhil']) got.push(await assignLead(TID, await lead(n)));
  expect(got).toEqual([M1, F1, M2, F2, M1, F1]);
  const l: any = await Lead.findOne({ name: 'Manasa' }).lean();
  expect(l.activities.at(-1).description).toBe('Assigned automatically by round robin (gender preference)');
});

it('when no counsellor of the preferred gender is free, the lead still gets the normal rotation', async () => {
  await save({ mode: 'round_robin', genderPreference: 'opposite', members: team({ [M1]: { available: false }, [M2]: { maxPerDay: 0 } }) });
  const got = await assignLead(TID, await lead('Manasa'));
  expect([F1, F2]).toContain(got);
  const l: any = await Lead.findOne({ name: 'Manasa' }).lean();
  expect(l.activities.at(-1).description).toBe('Assigned automatically by round robin');
});

it('an unknown name uses the normal rotation; a counsellor with no gender takes only those (and fallbacks)', async () => {
  await save({ mode: 'round_robin', genderPreference: 'opposite', members: [{ userId: M1, gender: 'male' }, { userId: F1, gender: null }] });
  expect(await assignLead(TID, await lead('Divya'))).toBe(M1);
  expect(await assignLead(TID, await lead('Praveen'))).toBe(M1); // no woman marked: normal rotation (M1 then F1 …)
  const got = [await assignLead(TID, await lead('Sai')), await assignLead(TID, await lead('Kiran'))];
  expect(got.sort()).toEqual([M1, F1].sort());
});

it('rules mode: the rule\'s own counsellors first, the preference inside them', async () => {
  await save({
    mode: 'rules', genderPreference: 'opposite', members: team(),
    rules: [{ name: 'Java', sources: [], courses: ['java'], members: [F1, M2] }],
  });
  expect(await assignLead(TID, await lead('Manasa', { courseInterest: ['Java Full Stack'] }))).toBe(M2);
  expect(await assignLead(TID, await lead('Praveen', { courseInterest: ['Java Full Stack'] }))).toBe(F1);
  expect(await assignLead(TID, await lead('Divya', { courseInterest: ['Python'] }))).toBe(M1); // no rule: everyone, preference applies
});

it('a lead saved without a gender (old lead, or a raw insert) is guessed at assignment, and the guess is kept', async () => {
  await save({ mode: 'round_robin', genderPreference: 'opposite', members: team() });
  const id = await lead('Keerthana');
  await Lead.updateOne({ _id: id }, { $unset: { gender: 1, genderSource: 1 } });
  expect(await assignLead(TID, id)).toBe(M1);
  expect((await Lead.findById(id).lean() as any).gender).toBe('female');
});

it('a member\'s empty gender is taken from their Employee record; the one chosen on the page wins', async () => {
  await Employee.collection.insertMany([
    { tenantId: T, userId: new mongoose.Types.ObjectId(F1), employeeCode: 'E1', gender: 'Female' },
    { tenantId: T, userId: new mongoose.Types.ObjectId(M1), employeeCode: 'E2', gender: 'Female' },
  ] as any);
  await save({ mode: 'round_robin', genderPreference: 'opposite', members: [{ userId: M1, gender: 'male' }, { userId: F1 }] });
  const g = await memberGenders(TID, (await LeadAssignmentConfig.findOne({ tenantId: T }))!);
  expect(g.get(M1)).toBe('male');
  expect(g.get(F1)).toBe('female');
  expect(await assignLead(TID, await lead('Praveen'))).toBe(F1);
});

it('saving keeps only male / female and the two preference values', async () => {
  const c = await save({ mode: 'round_robin', genderPreference: 'nonsense', members: [{ userId: M1, gender: 'other' }, { userId: F1, gender: 'female' }] });
  expect(c.genderPreference).toBe('off');
  expect(c.members.map((m: any) => m.gender)).toEqual([null, 'female']);
});
