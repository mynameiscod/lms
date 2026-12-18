/**
 * Seat reservation confirmation email (owner decision 2026-12-18): moving a lead to Seat Reserved ›
 * "Reservation paid" needs the student's email, the amount paid and the course, and sends the
 * confirmation once. Real database; the mailer is replaced.
 */
import mongoose from 'mongoose';
import { startMongo, stopMongo, clearCollections } from './mongoHarness';

jest.setTimeout(240_000);

jest.mock('../../services/settingsService', () => ({
  getStr: (_k: string, fallback = '') => fallback,
  getNum: (_k: string, fallback: number) => fallback,
  setMany: jest.fn(),
}));
jest.mock('../../services/googleSheetSyncService', () => ({ pushLeadStageChange: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../services/whatsAppDripService', () => ({ scheduleDripOnStageEntry: jest.fn().mockResolvedValue(undefined) }));

import Lead from '../../models/Lead';
import LeadStage from '../../models/LeadStage';
import LeadSubStage from '../../models/LeadSubStage';
import User from '../../models/User';
import { changeStage } from '../../services/leadLifecycleService';
import {
  seatMailer, seatConfirmationEmail, sendSeatConfirmation, sendsSeatEmail, cleanSeatDetails, seatRef,
} from '../../services/seatConfirmationService';

const T = new mongoose.Types.ObjectId();
let fresh: any, seat: any, paid: any, balance: any;
let A = '';
let sent: { to: string; subject: string; html: string }[] = [];
let mailerWorks = true;

beforeAll(async () => { await startMongo(); });
afterAll(async () => { await stopMongo(); });
beforeEach(async () => {
  await clearCollections();
  sent = []; mailerWorks = true;
  jest.spyOn(seatMailer, 'send').mockImplementation(async (_t, to, subject, html) => { if (!mailerWorks) return false; sent.push({ to, subject, html }); return true; });
  const mk = (name: string, order: number, extra: any = {}) => LeadStage.create({ tenantId: T, name, order, color: '#000000', isActive: true, ...extra } as any);
  fresh = await mk('New Lead', 0, { milestone: 'new', isDefault: true });
  seat = await mk('Seat Reserved', 5, { milestone: 'seat_reserved' });
  paid = await LeadSubStage.create({ tenantId: T, stageId: seat._id, name: 'Reservation paid' });
  balance = await LeadSubStage.create({ tenantId: T, stageId: seat._id, name: 'Balance pending' });
  A = String((await User.collection.insertOne({ tenantId: T, email: 'priya@x.in', firstName: 'Priya', lastName: 'Sharma', phone: '+91 98765 43210', role: 'TENANT_ADMIN', isActive: true } as any)).insertedId);
});
afterEach(() => jest.restoreAllMocks());

const newLead = (over: any = {}) => Lead.create({
  tenantId: T, name: 'M. Nusrath Jahan', phone: `98765${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, stageId: fresh._id, createdBy: A,
  assignedTo: A, courseInterest: ['Java Full Stack with AI'], ...over,
} as any);
const move = (leadId: any, subId: any, seatDetails?: any, source: any = 'manual') => changeStage({
  tenantId: String(T), leadId: String(leadId), stageId: String(seat._id), subStageId: String(subId), actor: { id: A, role: 'TENANT_ADMIN' }, source, seatDetails,
});
const reload = (id: any): Promise<any> => Lead.findById(id).lean() as any;
const details = { email: 'Nusrath@Gmail.com ', amountPaid: '5,000', course: 'Java Full Stack with AI' };

describe('which moves send it', () => {
  it('Seat Reserved › Reservation paid only; Balance pending and other stages do not', () => {
    expect(sendsSeatEmail(seat, paid, true)).toBe(true);
    expect(sendsSeatEmail(seat, balance, true)).toBe(false);
    expect(sendsSeatEmail(seat, null, false)).toBe(true);
    expect(sendsSeatEmail(fresh, null, false)).toBe(false);
  });

  it('checks what the counsellor typed', () => {
    expect(cleanSeatDetails(details)).toEqual({ email: 'nusrath@gmail.com', amountPaid: 5000, course: 'Java Full Stack with AI' });
    expect(() => cleanSeatDetails({ ...details, email: '' })).toThrow(/email/);
    expect(() => cleanSeatDetails({ ...details, email: 'nusrath@gmail' })).toThrow(/does not look right/);
    expect(() => cleanSeatDetails({ ...details, amountPaid: '0' })).toThrow(/how much/);
    expect(() => cleanSeatDetails({ ...details, course: ' ' })).toThrow(/course/);
  });
});

describe('moving a lead to Reservation paid', () => {
  it('refuses without the email and amount, and moves nothing', async () => {
    const l = await newLead();
    await expect(move(l._id, paid._id)).rejects.toMatchObject({ code: 'SEAT_DETAILS_REQUIRED' });
    await expect(move(l._id, paid._id, { ...details, amountPaid: '' })).rejects.toMatchObject({ code: 'SEAT_DETAILS_REQUIRED' });
    expect(String((await reload(l._id)).stageId)).toBe(String(fresh._id));
    expect(sent).toHaveLength(0);
  });

  it('sends the confirmation once, saves the details and the email on the lead', async () => {
    const l = await newLead();
    const r = await move(l._id, paid._id, details);
    expect(r.seatEmail).toEqual({ sent: true, to: 'nusrath@gmail.com' });
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('Seat Reservation Confirmation – Java Full Stack with AI');
    expect(sent[0].html).toContain('Your seat is reserved, Nusrath!');
    expect(sent[0].html).toContain('Dear M. Nusrath Jahan,');
    expect(sent[0].html).toContain('₹5,000');
    expect(sent[0].html).toContain('Updates are coming on your WhatsApp');
    expect(sent[0].html).toContain(seatRef(l._id));
    expect(sent[0].html).toContain('Priya Sharma');
    expect(sent[0].html).toContain('https://wa.me/919876543210');

    const after = await reload(l._id);
    expect(after.email).toBe('nusrath@gmail.com');
    expect(after.seatConfirmation).toMatchObject({ email: 'nusrath@gmail.com', amountPaid: 5000, course: 'Java Full Stack with AI', attempts: 1, error: null });
    expect(after.seatConfirmation.sentAt).toBeTruthy();
    expect(after.activities.some((a: any) => a.description === '📧 Seat reservation confirmation sent to nusrath@gmail.com (₹5,000 paid, Java Full Stack with AI)')).toBe(true);

    // Moving to Balance pending and back does not send it again, and asks for nothing.
    await move(l._id, balance._id);
    const again = await move(l._id, paid._id);
    expect(again.seatEmail).toBeUndefined();
    expect(sent).toHaveLength(1);
  });

  it('a bulk move or the edit form must move such leads one at a time', async () => {
    const l = await newLead();
    await expect(move(l._id, paid._id, details, 'bulk')).rejects.toMatchObject({ code: 'SEAT_DETAILS_REQUIRED' });
    await expect(move(l._id, paid._id, details, 'edit')).rejects.toMatchObject({ code: 'SEAT_DETAILS_REQUIRED' });
    // A workflow's move is not blocked and sends nothing.
    await move(l._id, paid._id, undefined, 'automation');
    expect(String((await reload(l._id)).subStageId)).toBe(String(paid._id));
    expect(sent).toHaveLength(0);
  });

  it('a failed send still moves the lead; Resend sends it, also to a corrected address', async () => {
    const l = await newLead();
    mailerWorks = false;
    const r = await move(l._id, paid._id, details);
    expect(r.status).toBe('moved');
    expect(r.seatEmail).toMatchObject({ sent: false });
    let after = await reload(l._id);
    expect(after.seatConfirmation.sentAt).toBeUndefined();
    expect(after.seatConfirmation.error).toMatch(/did not accept/);

    mailerWorks = true;
    const out = await sendSeatConfirmation(String(T), l._id, A, 'nusrath.j@gmail.com');
    expect(out).toEqual({ sent: true, to: 'nusrath.j@gmail.com' });
    after = await reload(l._id);
    expect(after.seatConfirmation).toMatchObject({ email: 'nusrath.j@gmail.com', attempts: 2, error: null });
    expect(sent.map(s => s.to)).toEqual(['nusrath.j@gmail.com']);
  });
});

describe('the email', () => {
  it('escapes what was typed and drops the counsellor box when there is none', () => {
    const m = seatConfirmationEmail({ name: '<b>Ravi</b>', course: 'Python & AI', amountPaid: 2500.5, ref: 'CB-1', counsellor: null });
    expect(m.html).toContain('&lt;b&gt;Ravi&lt;/b&gt;');
    expect(m.html).toContain('Python &amp; AI');
    expect(m.html).not.toContain('Your counsellor');
    expect(m.html).toContain('₹2,500.5');
    expect(m.text).toContain('Reservation amount paid: ₹2,500.5');
  });
});
