/**
 * Sales call coach v2 (docs/design/sales-call-coach.md): the playbook is saved with versions, the
 * coach keeps only quotes that are really in the transcript, a credit refusal waits without
 * using up a try, and calls stuck mid-analysis are retried, then marked failed after 3 tries.
 */
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(120_000);
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'test-key';

const mockPost = jest.fn();
jest.mock('axios', () => {
  const actual = jest.requireActual('axios');
  return { __esModule: true, ...actual, default: Object.assign(Object.create(actual.default), { post: (...a: any[]) => mockPost(...a), create: actual.default.create, get: actual.default.get }) };
});
const mockAi = jest.fn();
jest.mock('../../services/aiGateway', () => ({
  __esModule: true,
  aiComplete: (...a: any[]) => mockAi(...a),
  recordUsage: async () => {},
}));

import SalesCallRecording from '../../models/SalesCallRecording';
import { SalesPlaybookVersion } from '../../models/SalesPlaybook';
import { savePlaybook, setCoachEnabled, getPlaybook, playbookText, STARTER_PLAYBOOK } from '../../services/salesPlaybookService';
import { parseCoach, quoteInTranscript, coachRecording, inventsNumbers, looksCut } from '../../services/salesCallCoachService';
import { retryStuckRecordings } from '../../services/salesCallRecordingService';

const tenantId = String(new mongoose.Types.ObjectId());
const userId = String(new mongoose.Types.ObjectId());
const dir = path.join(process.cwd(), 'uploads', 'sales-calls');
const name = `coach-test-${Date.now()}.mp3`;

const TRANSCRIPT = 'Hello Tarun, I am calling from CodeBegun. You attended the demo yesterday, right? Yes madam. Fees konchem ekkuva undi madam. So tell me how much you can pay? I can pay twenty thousand. The fee is 25000 only for you.';

const coachJson = (over: any = {}) => JSON.stringify({
  language: 'Telugu + English', callType: 'after_demo', summary: 'Tarun attended the demo and finds the fee high.',
  scores: { opening: 70, needsDiscovery: 30, productKnowledge: 50, objectionHandling: 20, closingAttempt: 40, professionalism: 80 },
  qualityScore: 45, topTip: 'Answer a fee concern with the outcome before the number.',
  strengths: [{ quote: 'You attended the demo yesterday, right?', why: 'Good context' }, { quote: 'Something never said on the call', why: 'invented' }],
  moments: [
    { kind: 'objection', leadSaid: 'Fees konchem ekkuva undi madam', agentSaid: 'So tell me how much you can pay?', why: 'Went straight to price.', betterLine: 'Ardham ayyindi Tarun, mundu job outcome chuddam...', betterLineEnglish: 'I understand...', playbookRef: 'Fees are high' },
    { kind: 'weak_close', leadSaid: '', agentSaid: 'Please join today and get a free laptop', why: 'invented quote', betterLine: 'x' },
  ],
  playbookSteps: [{ step: 'Greet and give the reason', status: 'done' }, { step: 'Fix the next step', status: 'bogus' }],
  wrongInfo: [{ said: 'The fee is 25000 only for you', correct: 'Java Full Stack is ₹30,000' }, { said: 'You will get a job in 3 months', correct: 'Never promise' }],
  nextCall: 'Tarun, I checked the EMI option for you...', leadInterest: 'medium', sentiment: 'neutral', objectionsRaised: ['fees'],
  ...over,
});

beforeAll(async () => {
  await startMongo();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.alloc(4000, 1));
});
afterAll(async () => { fs.rmSync(path.join(dir, name), { force: true }); await stopMongo(); });
beforeEach(() => { mockPost.mockReset(); mockAi.mockReset(); });

describe('playbook', () => {
  it('starts from the starter content, saves with versions, and the coach switch needs a saved playbook', async () => {
    const start = await getPlaybook(tenantId);
    expect(start.version).toBe(0);
    expect(start.steps.length).toBe(STARTER_PLAYBOOK.steps.length);
    await expect(setCoachEnabled(tenantId, true, userId)).rejects.toThrow(/Save the playbook first/);

    const v1 = await savePlaybook(tenantId, { ...STARTER_PLAYBOOK, courses: [{ name: 'Java Full Stack', fee: '₹30,000' }, { name: '' }], offers: [{ text: 'Old offer', validUntil: '2020-01-01' }, { text: 'Referral ₹1,500' }] }, userId);
    expect(v1.version).toBe(1);
    expect(v1.courses).toHaveLength(1); // the empty row is dropped
    const v2 = await savePlaybook(tenantId, { ...v1, about: 'We teach software.' }, userId);
    expect(v2.version).toBe(2);
    expect(await SalesPlaybookVersion.countDocuments({ tenantId })).toBe(2);
    await expect(savePlaybook(tenantId, { steps: [] }, userId)).rejects.toThrow(/at least one call step/);

    const on: any = await setCoachEnabled(tenantId, true, userId);
    expect(on.coachEnabled).toBe(true);

    const text = playbookText(v2);
    expect(text).toContain('Java Full Stack');
    expect(text).toContain('Referral ₹1,500');
    expect(text).not.toContain('Old offer'); // expired offers are never shown to the coach
  });
});

describe('grounding', () => {
  it('finds quotes loosely, in any script', () => {
    expect(quoteInTranscript('so tell me, how much can you pay', 'Okay. So tell me how much you can pay? Fine')).toBe(true);
    expect(quoteInTranscript('ఫీజు కొంచెం ఎక్కువ', 'అవును మేడం. ఫీజు కొంచెం ఎక్కువ ఉంది.')).toBe(true);
    expect(quoteInTranscript('you will get a free laptop', TRANSCRIPT)).toBe(false);
  });

  it('keeps only grounded moments, strengths and wrong-info alerts', () => {
    const a = parseCoach(coachJson(), TRANSCRIPT)!;
    expect(a.moments).toHaveLength(1);
    expect(a.moments[0].agentSaid).toBe('So tell me how much you can pay?');
    expect(a.strengths).toHaveLength(1);
    expect(a.wrongInfo).toEqual([{ said: 'The fee is 25000 only for you', correct: 'Java Full Stack is ₹30,000' }]);
    expect(a.playbookSteps[1].status).toBe('missed'); // an unknown status is read as missed
    expect(a.qualityScore).toBe(45);
    expect(parseCoach('not json', TRANSCRIPT)).toBeNull();
  });

  it('drops better lines with made-up numbers, but allows clock times and numbers from the call or playbook', () => {
    expect(inventsNumbers('We have tie-ups with 60+ companies', TRANSCRIPT)).toBe(true);
    expect(inventsNumbers('Can I call you tomorrow at 6 PM or 11:30 am?', TRANSCRIPT)).toBe(false);
    expect(inventsNumbers('The fee is ₹35,000 with EMI', 'Java | fee: ₹35,000')).toBe(false);
    const a = parseCoach(coachJson({ moments: [{ kind: 'objection', leadSaid: 'Fees konchem ekkuva undi madam', why: 'x', betterLine: 'We have 60+ hiring partners' }] }), TRANSCRIPT)!;
    expect(a.moments).toHaveLength(0);
  });

  it('spots a transcript cut short', () => {
    expect(looksCut('Hello?', 75)).toBe(true);
    expect(looksCut('x'.repeat(700), 75)).toBe(false);
    expect(looksCut('Hello?', 12)).toBe(false); // a very short call is just short
  });
});

describe('coaching a recording', () => {
  const make = (over: any = {}) => SalesCallRecording.create({
    tenantId, leadId: new mongoose.Types.ObjectId(), recordedBy: userId, audioUrl: `uploads/sales-calls/${name}`, fileName: 'call.mp3', status: 'uploaded', ...over,
  } as any);

  it('transcribes without forcing English and saves a v2 analysis', async () => {
    const rec: any = await make();
    mockPost.mockResolvedValue({ data: { text: TRANSCRIPT, duration: 95 } });
    mockAi.mockResolvedValue(coachJson());
    const pb = await getPlaybook(tenantId);
    await coachRecording(await SalesCallRecording.findById(rec._id), pb);

    const form = mockPost.mock.calls[0][1];
    const body = (form as any)._streams.filter((x: unknown) => typeof x === 'string').join('');
    expect(body).not.toMatch(/name="language"/);
    expect(body).toContain('gpt-4o-transcribe');
    expect(body).toContain('Java Full Stack'); // the playbook's course names help spelling

    const saved: any = await SalesCallRecording.findById(rec._id).lean();
    expect(saved.status).toBe('processed');
    expect(saved.analysis.version).toBe(2);
    expect(saved.analysis.playbookVersion).toBe(2);
    expect(saved.analysis.moments).toHaveLength(1);
    expect(saved.analysis.wrongInfo).toHaveLength(1);
    expect(saved.analysis.transcript).toBe(TRANSCRIPT);
    expect(saved.attempts).toBe(1);
    const prompt = mockAi.mock.calls[0][0];
    expect(prompt.prefer).toBe('anthropic');
    expect(prompt.user).toContain('Referral ₹1,500');
  });

  it('retries in English with whisper-1 when the transcript comes back cut short, and keeps the longer one', async () => {
    const rec: any = await make();
    mockPost.mockResolvedValueOnce({ data: { text: 'Hello?', duration: 75 } }).mockResolvedValueOnce({ data: { text: TRANSCRIPT, duration: 75, segments: [{ start: 12, text: 'So tell me how much you can pay?' }] } });
    mockAi.mockResolvedValue(coachJson());
    await coachRecording(await SalesCallRecording.findById(rec._id), await getPlaybook(tenantId));
    expect(mockPost).toHaveBeenCalledTimes(2);
    const retry = (mockPost.mock.calls[1][1] as any)._streams.filter((x: unknown) => typeof x === 'string').join('');
    expect(retry).toContain('whisper-1');
    const saved: any = await SalesCallRecording.findById(rec._id).lean();
    expect(saved.analysis.transcript).toBe(TRANSCRIPT);
    expect(saved.analysis.moments[0].atSec).toBe(12);
  });

  it('does not coach a call where almost nothing was said', async () => {
    const rec: any = await make();
    mockPost.mockResolvedValue({ data: { text: 'Hello? Hello?', duration: 8 } });
    await coachRecording(await SalesCallRecording.findById(rec._id), await getPlaybook(tenantId));
    const saved: any = await SalesCallRecording.findById(rec._id).lean();
    expect(saved.status).toBe('processed');
    expect(saved.analysis.tooShort).toBe(true);
    expect(mockAi).not.toHaveBeenCalled();
  });

  it('waits on an AI credit refusal without using up a try', async () => {
    const rec: any = await make();
    mockPost.mockResolvedValue({ data: { text: TRANSCRIPT, duration: 95 } });
    mockAi.mockRejectedValue(Object.assign(new Error('credit_balance too low'), { status: 402 }));
    await coachRecording(await SalesCallRecording.findById(rec._id), await getPlaybook(tenantId));
    const saved: any = await SalesCallRecording.findById(rec._id).lean();
    expect(saved.status).toBe('uploaded');
    expect(saved.attempts).toBe(0);
    expect(new Date(saved.retryAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('retries calls stuck mid-analysis, and gives up after 3 tries', async () => {
    const old = new Date(Date.now() - 30 * 60_000);
    const stuck: any = await make({ status: 'processing', attempts: 1 });
    const spent: any = await make({ status: 'processing', attempts: 3 });
    await SalesCallRecording.collection.updateMany({ _id: { $in: [stuck._id, spent._id] } }, { $set: { updatedAt: old } });
    mockPost.mockResolvedValue({ data: { text: TRANSCRIPT, duration: 95 } });
    mockAi.mockResolvedValue(coachJson());

    await retryStuckRecordings(10);
    const a: any = await SalesCallRecording.findById(stuck._id).lean();
    const b: any = await SalesCallRecording.findById(spent._id).lean();
    expect(a.status).toBe('processed');
    expect(b.status).toBe('failed');
    expect(b.errorMessage).toMatch(/3 tries/);
  });
});

