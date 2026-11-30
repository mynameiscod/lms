/**
 * HR Letters (P1, offer letters) — real routes, real database.
 * Covers: permissions (prepare vs approve), salary breakup, approval gate, edit-after-approval,
 * send (email with PDF, link-only), the public link (view, code, accept, decline, documents),
 * the employee created on acceptance, withdraw and expiry.
 */
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startMongo, stopMongo } from './mongoHarness';

jest.setTimeout(180_000);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'hr-letters-integration-test-secret-0123456789abcdef';

const sentMail: any[] = [];
jest.mock('../../services/emailService', () => ({
  EmailService: jest.fn().mockImplementation(() => ({
    sendGenericEmail: jest.fn(async (to: string, subject: string, html: string, _text?: string, attachments?: any[]) => { sentMail.push({ to, subject, html, attachments }); return true; }),
  })),
}));
// The code itself is covered by the OTP service's own tests; here a fixed code stands in for the phone.
jest.mock('../../services/assessmentOtpService', () => {
  const actual = jest.requireActual('../../services/assessmentOtpService');
  const issued = new Set<string>();
  return {
    ...actual,
    sendOtp: jest.fn(async (_t: string, key: string) => { issued.add(key); return { sent: true, channel: 'whatsapp' }; }),
    verifyOtp: jest.fn(async (key: string, code: string) => (!issued.has(key) ? 'not_found' : code === '424242' ? (issued.delete(key), 'ok') : 'invalid')),
  };
});

import User from '../../models/User';
import Tenant from '../../models/Tenant';
import Role from '../../models/Role';
import Employee from '../../models/Employee';
import { HrLetter } from '../../models/HrLetter';
import hrLetterRoutes, { publicLetterRoutes } from '../../routes/hrLetterRoutes';
import { computeSalary, DEFAULT_RULES, runJoiningDay, runReminders, tenure } from '../../services/hrLetterService';

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use('/hr', hrLetterRoutes);
app.use('/pub', publicLetterRoutes);

let tenantId = '';
const ids: Record<string, string> = {};
const tokens: Record<string, string> = {};
const call = (who: string, method: 'get' | 'post' | 'put' | 'delete', p: string, body?: any) =>
  (request(app) as any)[method](`/hr${p}`).set('Authorization', `Bearer ${tokens[who]}`).set('X-Tenant-Id', tenantId).send(body);
const pub = (method: 'get' | 'post', p: string, body?: any) => (request(app) as any)[method](`/pub${p}`).send(body);
const tokenOf = (link: string) => link.split('/letters/')[1];

beforeAll(async () => {
  await startMongo();
  const t: any = await Tenant.create({ name: 'Acme Academy', slug: 'acme', domain: 'acme.test', isActive: true, adminId: new mongoose.Types.ObjectId() } as any);
  tenantId = String(t._id);
  const hrRole: any = await Role.create({ name: 'HR executive', permissions: ['manage_hr_letters'], tenantId: t._id } as any);
  const mk = async (who: string, role: string, customRoleId?: any) => {
    const u: any = await User.create({ tenantId: t._id, firstName: who, lastName: 'T', email: `${who}@acme.test`, password: 'x', role, isActive: true, ...(customRoleId ? { customRoleId } : {}) });
    ids[who] = String(u._id);
    tokens[who] = jwt.sign({ id: ids[who], email: u.email, role, tenantId }, process.env.JWT_SECRET as string);
  };
  await mk('admin', 'TENANT_ADMIN');
  await mk('hr', 'STAFF', hrRole._id);
  await mk('stu', 'STUDENT');
  const e: any = await Employee.create({ tenantId: t._id, employeeCode: 'EMP-001', firstName: 'Meena', lastName: 'Rao', phone: '9876500001', personalEmail: 'meena@x.test', designation: 'Trainer', department: 'Training', currentCtc: 360000, status: 'active' });
  ids.meena = String(e._id);
});
afterAll(stopMongo);

describe('salary breakup', () => {
  it('adds up exactly to the CTC, with PF capped', () => {
    const rows = computeSalary(600000, DEFAULT_RULES);
    expect(rows.reduce((n, r) => n + r.annual, 0)).toBe(600000);
    expect(rows.find((r) => /basic/i.test(r.name))!.annual).toBe(240000);
    expect(rows.find((r) => /HRA/.test(r.name))!.annual).toBe(120000);
    expect(rows.find((r) => /PF/.test(r.name))!.annual).toBe(21600); // 12% of basic = 28,800, capped at 1,800/month
  });
});

let letterId = ''; let link = '';

describe('preparing and approving', () => {
  it('students cannot reach letters', async () => {
    expect((await call('stu', 'get', '/')).status).toBe(403);
  });

  it('HR prepares an offer for a new candidate from the default template', async () => {
    const r = await call('hr', 'post', '/', {
      type: 'offer', candidate: { firstName: 'Arjun', lastName: 'Kumar', phone: '9876543210', email: 'arjun@x.test' },
      fields: { designation: 'Java Trainer', department: 'Training', employmentType: 'Full-time', workLocation: 'Hyderabad', ctc: 480000, reportingManagerId: ids.meena },
    });
    expect(r.status).toBe(200);
    letterId = r.body.data._id;
    expect(r.body.data.status).toBe('draft');
    expect(r.body.data.body).toContain('Dear Arjun');
    expect(r.body.data.body).toContain('Java Trainer');
    expect(r.body.data.fields.reportingManagerName).toBe('Meena Rao');
    expect(r.body.data.salaryRows.reduce((n: number, x: any) => n + x.annual, 0)).toBe(480000);
  });

  it('cannot go for approval without a joining date', async () => {
    expect((await call('hr', 'post', `/${letterId}/submit`)).status).toBe(400);
    expect((await call('hr', 'put', `/${letterId}`, { fields: { joiningDate: '2026-12-15' }, refill: true })).status).toBe(200);
  });

  it('a mismatched salary table is refused', async () => {
    const r = await call('hr', 'put', `/${letterId}`, { salaryRows: [{ name: 'Basic', annual: 100000 }] });
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/adds up/);
  });

  it('HR can submit but not approve or send an unapproved letter', async () => {
    expect((await call('hr', 'post', `/${letterId}/submit`)).body.data.status).toBe('pending_approval');
    expect((await call('hr', 'post', `/${letterId}/approve`)).status).toBe(403);
    expect((await call('hr', 'post', `/${letterId}/send`)).status).toBe(409);
  });

  it('a rejection needs a note and returns it to draft', async () => {
    expect((await call('admin', 'post', `/${letterId}/reject`, {})).status).toBe(400);
    const r = await call('admin', 'post', `/${letterId}/reject`, { note: 'Make it Senior Java Trainer' });
    expect(r.body.data.status).toBe('draft');
    expect(r.body.data.rejectionNote).toMatch(/Senior/);
  });

  it('editing after approval needs approval again', async () => {
    await call('hr', 'put', `/${letterId}`, { fields: { designation: 'Senior Java Trainer' }, refill: true });
    await call('hr', 'post', `/${letterId}/submit`);
    expect((await call('admin', 'post', `/${letterId}/approve`)).body.data.status).toBe('approved');
    const edited = await call('hr', 'put', `/${letterId}`, { subject: 'Offer of employment — Senior Java Trainer (revised)' });
    expect(edited.body.data.status).toBe('draft');
    await call('hr', 'post', `/${letterId}/submit`);
    expect((await call('admin', 'post', `/${letterId}/approve`)).body.data.approvedByName).toBe('admin T');
  });

  it('the draft preview is a PDF', async () => {
    const r = await call('hr', 'get', `/${letterId}/preview.pdf`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
  });
});

describe('sending and the person\'s response', () => {
  it('sends by email with the PDF attached and numbers the letter', async () => {
    const r = await call('hr', 'post', `/${letterId}/send`);
    expect(r.status).toBe(200);
    link = r.body.data.link;
    expect(link).toMatch(/\/letters\/[\w-]{40,}$/);
    expect(r.body.data.sentVia).toEqual(['email']); // no WhatsApp template assigned in the test tenant
    expect(r.body.data.letter.status).toBe('sent');
    expect(r.body.data.letter.refNo).toMatch(/^HR\/\d{4}\/0001$/);
    const mail = sentMail.find((m) => m.to === 'arjun@x.test');
    expect(mail.attachments[0].content.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('opening the link marks it viewed and shows the letter', async () => {
    const r = await pub('get', `/${tokenOf(link)}`);
    expect(r.status).toBe(200);
    expect(r.body.data.toName).toBe('Arjun Kumar');
    expect(r.body.data.subject).toMatch(/revised/);
    expect(r.body.data.phoneMasked).toBe('••••••3210');
    expect((await call('hr', 'get', `/${letterId}`)).body.data.status).toBe('viewed');
  });

  it('accepting needs the exact name and the code', async () => {
    const tk = tokenOf(link);
    expect((await pub('post', `/${tk}/accept`, { name: 'Arjun Kumar', code: '424242', agree: true })).body.message).toMatch(/code first/);
    expect((await pub('post', `/${tk}/otp`)).status).toBe(200);
    expect((await pub('post', `/${tk}/accept`, { name: 'Someone Else', code: '424242', agree: true })).status).toBe(400);
    expect((await pub('post', `/${tk}/accept`, { name: 'arjun  kumar', code: '000000', agree: true })).body.message).toMatch(/not correct/);
    const ok = await pub('post', `/${tk}/accept`, { name: 'arjun  kumar', code: '424242', agree: true });
    expect(ok.status).toBe(200);
    expect(ok.body.data.newHire).toBe(true);
  });

  it('the new hire is now an employee on probation with the offer details', async () => {
    const l: any = await HrLetter.findById(letterId).lean();
    expect(l.status).toBe('accepted');
    expect(l.signedPdfFileId).toBeTruthy();
    const e: any = await Employee.findById(l.createdEmployeeId).lean();
    expect(e).toMatchObject({ firstName: 'Arjun', designation: 'Senior Java Trainer', status: 'probation', currentCtc: 480000, phone: '9876543210' });
    expect(String(e.reportingManagerId)).toBe(ids.meena);
    expect(e.documents.some((d: any) => /signed/.test(d.name))).toBe(true);
    expect(e.probationEndDate).toBeTruthy();
  });

  it('a second response is refused, and the signed copy downloads', async () => {
    expect((await pub('post', `/${tokenOf(link)}/decline`, { reason: 'x' })).status).toBe(409);
    const r = await pub('get', `/${tokenOf(link)}/letter.pdf`);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
  });

  it('joining documents: required ones must be uploaded before finishing', async () => {
    const tk = tokenOf(link);
    expect((await pub('post', `/${tk}/documents-done`)).status).toBe(400);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]);
    for (const key of ['photo', 'pan', 'aadhaar']) {
      const r = await (request(app) as any).post(`/pub/${tk}/documents/${key}`).attach('file', png, { filename: `${key}.png`, contentType: 'image/png' });
      expect(r.status).toBe(200);
    }
    const done = await pub('post', `/${tk}/documents-done`);
    expect(done.status).toBe(200);
    expect(done.body.data.docsCompletedAt).toBeTruthy();
    const l: any = await HrLetter.findById(letterId).lean();
    const e: any = await Employee.findById(l.createdEmployeeId).lean();
    expect(e.documents.filter((d: any) => ['PAN card', 'Aadhaar card'].includes(d.kind))).toHaveLength(2);
  });
});

describe('existing employee, decline, link-only, withdraw and expiry', () => {
  let meenaLetter = ''; let meenaLink = '';
  it('a letter for an existing employee is prefilled from their record', async () => {
    const r = await call('hr', 'post', '/', { type: 'offer', employeeId: ids.meena, fields: { joiningDate: '2027-01-01' } });
    meenaLetter = r.body.data._id;
    expect(r.body.data.fields).toMatchObject({ designation: 'Trainer', department: 'Training', ctc: 360000 });
    await call('hr', 'post', `/${meenaLetter}/submit`);
    await call('admin', 'post', `/${meenaLetter}/approve`);
  });

  it('"copy link" issues it without sending anything', async () => {
    const before = sentMail.length;
    const r = await call('hr', 'post', `/${meenaLetter}/send`, { linkOnly: true });
    expect(r.body.data.sentVia).toEqual(['link']);
    expect(sentMail.length).toBe(before);
    meenaLink = r.body.data.link;
  });

  it('declining needs a reason and is recorded', async () => {
    const tk = tokenOf(meenaLink);
    expect((await pub('post', `/${tk}/decline`, { reason: '' })).status).toBe(400);
    expect((await pub('post', `/${tk}/decline`, { reason: 'Staying in my current role' })).status).toBe(200);
    expect((await call('hr', 'get', `/${meenaLetter}`)).body.data).toMatchObject({ status: 'declined', declineReason: 'Staying in my current role' });
  });

  it('withdrawing kills the link; an expired offer cannot be accepted', async () => {
    const a = await call('hr', 'post', '/', { type: 'offer', candidate: { firstName: 'Kiran', phone: '9876500099' }, fields: { designation: 'Counsellor', joiningDate: '2027-02-01', ctc: 300000 } });
    const id = a.body.data._id;
    await call('hr', 'post', `/${id}/submit`); await call('admin', 'post', `/${id}/approve`);
    const s1 = await call('hr', 'post', `/${id}/send`, { linkOnly: true });
    expect((await call('hr', 'post', `/${id}/withdraw`, {})).status).toBe(400); // a sent letter needs a reason
    expect((await call('hr', 'post', `/${id}/withdraw`, { reason: 'Position filled' })).body.data.status).toBe('withdrawn');
    expect((await pub('get', `/${tokenOf(s1.body.data.link)}`)).status).toBe(404);

    const b = await call('hr', 'post', '/', { type: 'offer', candidate: { firstName: 'Divya', phone: '9876500098' }, fields: { designation: 'Counsellor', joiningDate: '2027-02-01', ctc: 300000 } });
    const id2 = b.body.data._id;
    await call('hr', 'post', `/${id2}/submit`); await call('admin', 'post', `/${id2}/approve`);
    const s2 = await call('hr', 'post', `/${id2}/send`, { linkOnly: true });
    await HrLetter.updateOne({ _id: id2 }, { $set: { validUntil: new Date(Date.now() - 1000) } });
    expect((await pub('get', `/${tokenOf(s2.body.data.link)}`)).body.data.status).toBe('expired');
    expect((await pub('post', `/${tokenOf(s2.body.data.link)}/otp`)).status).toBe(410);
  });

  it('the list shows counts and finds letters by name', async () => {
    const r = await call('admin', 'get', '/?search=arjun');
    expect(r.body.data.letters).toHaveLength(1);
    expect(r.body.data.counts.accepted).toBe(1);
  });
});

describe('P2: appointment, hike, experience / relieving, joining day and reminders', () => {
  it('tenure reads naturally', () => {
    expect(tenure('2024-01-15', '2026-04-20')).toBe('2 years 3 months');
    expect(tenure('2026-01-15', '2026-01-20')).toBe('less than a month');
  });

  it('letters other than offers need an existing employee', async () => {
    const r = await call('hr', 'post', '/', { type: 'experience', candidate: { firstName: 'X', phone: '9876500077' } });
    expect(r.status).toBe(400);
  });

  it('a hike letter is prefilled from the latest pay change and needs no reply', async () => {
    await Employee.updateOne({ _id: ids.meena }, {
      $set: { currentCtc: 420000, designation: 'Senior Trainer' },
      $push: {
        compensationHistory: { effectiveFrom: new Date('2027-04-01'), type: 'hike', ctc: 420000, previousCtc: 360000, hikePercent: 16.7 },
        roleHistory: { $each: [{ effectiveFrom: new Date('2024-01-01'), type: 'joining', designation: 'Trainer' }, { effectiveFrom: new Date('2027-04-01'), type: 'promotion', designation: 'Senior Trainer' }] },
      },
    });
    const r = await call('hr', 'post', '/', { type: 'hike', employeeId: ids.meena });
    expect(r.status).toBe(200);
    expect(r.body.data.fields).toMatchObject({ ctc: 420000, previousCtc: 360000, previousDesignation: 'Trainer' });
    expect(r.body.data.requiresAcceptance).toBe(false);
    expect(r.body.data.body).toContain('Rs. 3,60,000');
    expect(r.body.data.body).toContain('16.7%');
    const id = r.body.data._id;
    await call('hr', 'post', `/${id}/submit`); await call('admin', 'post', `/${id}/approve`);
    const s = await call('hr', 'post', `/${id}/send`);
    expect(s.body.data.letter).toMatchObject({ status: 'sent', validUntil: null });
    const e: any = await Employee.findById(ids.meena).lean();
    expect(e.documents.some((d: any) => d.kind === 'Hike / promotion letter')).toBe(true);
    const tk = tokenOf(s.body.data.link);
    expect((await pub('get', `/${tk}`)).body.data.requiresAcceptance).toBe(false);
    expect((await pub('post', `/${tk}/otp`)).status).toBe(409);
  });

  it('an experience letter needs the last working day, and states the tenure', async () => {
    const r = await call('hr', 'post', '/', { type: 'experience', employeeId: ids.meena, fields: { joiningDate: '2024-01-15' } });
    const id = r.body.data._id;
    expect((await call('hr', 'post', `/${id}/submit`)).body.message).toMatch(/last working day/);
    const u = await call('hr', 'put', `/${id}`, { fields: { exitDate: '2026-04-20' }, refill: true });
    expect(u.body.data.body).toContain('2 years 3 months');
    expect(u.body.data.includeSalaryTable).toBe(false);
    expect((await call('hr', 'post', `/${id}/submit`)).status).toBe(200);
  });

  it('on the joining day the appointment letter is prepared once, waiting for approval', async () => {
    const r = await runJoiningDay(tenantId, '2026-12-15');
    expect(r).toMatchObject({ prepared: 1, sent: 0 });
    const offer: any = await HrLetter.findById(letterId).lean();
    const appt: any = await HrLetter.findOne({ type: 'appointment', employeeId: offer.createdEmployeeId }).lean();
    expect(appt).toMatchObject({ status: 'pending_approval', source: 'joining_day', requiresAcceptance: true });
    expect(appt.body).toContain('Senior Java Trainer');
    expect((await runJoiningDay(tenantId, '2026-12-15')).prepared).toBe(0);
  });

  it('with "auto" it is approved and sent', async () => {
    const offer: any = await HrLetter.findById(letterId).lean();
    await HrLetter.updateOne({ type: 'appointment', employeeId: offer.createdEmployeeId }, { $set: { status: 'withdrawn' } });
    expect((await call('admin', 'put', '/settings', { appointmentOnJoining: 'auto' })).status).toBe(200);
    const r = await runJoiningDay(tenantId, '2026-12-15');
    expect(r).toMatchObject({ prepared: 1, sent: 1 });
    const appt: any = await HrLetter.findOne({ type: 'appointment', employeeId: offer.createdEmployeeId, status: { $ne: 'withdrawn' } }).lean();
    expect(appt.status).toBe('sent');
    expect(appt.approvedByName).toMatch(/Auto-approved/);
  });

  it('one reminder before an offer expires, repeating the same link', async () => {
    const a = await call('hr', 'post', '/', { type: 'offer', candidate: { firstName: 'Ravi', phone: '9876500055', email: 'ravi@x.test' }, fields: { designation: 'Counsellor', joiningDate: '2027-03-01', ctc: 300000 } });
    const id = a.body.data._id;
    await call('hr', 'post', `/${id}/submit`); await call('admin', 'post', `/${id}/approve`);
    const s = await call('hr', 'post', `/${id}/send`);
    await HrLetter.updateOne({ _id: id }, { $set: { validUntil: new Date(Date.now() + 86_400_000) } });
    expect((await runReminders(tenantId)).reminded).toBe(1);
    const mail = sentMail.filter((m) => m.to === 'ravi@x.test').pop();
    expect(mail.subject).toMatch(/Reminder/);
    expect(mail.html).toContain(tokenOf(s.body.data.link));
    expect((await runReminders(tenantId)).reminded).toBe(0);
    expect((await pub('get', `/${tokenOf(s.body.data.link)}`)).status).toBe(200);
  });

  it('every letter type has a ready template', async () => {
    const types = (await call('admin', 'get', '/templates')).body.data.map((x: any) => x.type);
    expect(new Set(types)).toEqual(new Set(['offer', 'appointment', 'hike', 'experience', 'relieving']));
  });
});
