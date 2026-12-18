/**
 * Seat reservation confirmation email (owner decision 2026-12-18).
 *
 * When a counsellor moves a lead to Seat Reserved › "Reservation paid", the stage window asks for
 * the student's email, the amount paid and the course, and this email goes out once. The lead page
 * shows when it went and can resend it. The wording follows the email the team used to send by hand
 * (3-day trial, refund rules); batch timings are shared on WhatsApp later.
 */
import mongoose from 'mongoose';
import Lead from '../models/Lead';
import User from '../models/User';
import { milestoneFromLegacy } from '../config/leadMilestones';

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MAX_AMOUNT = 1_000_000;
const LOGO = 'https://platform.codebegun.com/assets/logo.png';

export interface SeatDetails { email: string; amountPaid: number; course: string }

export class SeatDetailsError extends Error {
  constructor(message: string) { super(message); }
}

/**
 * Does moving a lead here send the confirmation? A Seat Reserved stage's "… paid" sub-stage
 * ("Reservation paid"), not "Balance pending"; a Seat Reserved stage without sub-stages counts too.
 */
export function sendsSeatEmail(stage: any, sub: any, stageHasSubStages: boolean): boolean {
  if (!stage || milestoneFromLegacy(stage) !== 'seat_reserved') return false;
  if (!sub) return !stageHasSubStages;
  return /paid/i.test(sub.name || '') && !/balance|pending/i.test(sub.name || '');
}

/** Clean and check what the counsellor typed. Throws SeatDetailsError with a sentence to show. */
export function cleanSeatDetails(raw: any): SeatDetails {
  const email = String(raw?.email || '').trim().toLowerCase();
  const amountPaid = Number(String(raw?.amountPaid ?? '').replace(/[,₹\s]/g, ''));
  const course = String(raw?.course || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!email) throw new SeatDetailsError("Enter the student's email: the seat confirmation goes there");
  if (!EMAIL.test(email) || email.length > 200) throw new SeatDetailsError('That email address does not look right');
  if (!Number.isFinite(amountPaid) || amountPaid <= 0) throw new SeatDetailsError('Enter how much the student paid for the reservation');
  if (amountPaid > MAX_AMOUNT) throw new SeatDetailsError('That amount looks too large');
  if (!course) throw new SeatDetailsError('Enter the course the seat is reserved for');
  return { email, amountPaid: Math.round(amountPaid * 100) / 100, course };
}

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const seatRef = (leadId: any) => `CB-${String(leadId).slice(-8).toUpperCase()}`;
/** "+91 98765 43210" → "919876543210" for wa.me; null when it is not a usable number. */
function waNumber(phone?: string | null): string | null {
  const d = String(phone || '').replace(/\D/g, '');
  if (d.length === 10) return `91${d}`;
  if (d.length === 12 && d.startsWith('91')) return d;
  return null;
}
const firstName = (name: string) => (name.replace(/^(mr|ms|mrs|dr)\.?\s+/i, '').split(/\s+/).find((p) => p.replace(/\./g, '').length > 1) || name).replace(/^[A-Z]\./, '');

export interface SeatEmailData {
  name: string; course: string; amountPaid: number; ref: string;
  counsellor?: { name: string; phone?: string | null } | null;
}

export function seatConfirmationEmail(d: SeatEmailData): { subject: string; html: string; text: string } {
  const name = d.name.trim() || 'Student';
  const course = d.course.trim();
  const wa = waNumber(d.counsellor?.phone);
  const row = (label: string, value: string, extra = '') =>
    `<tr><td style="padding:7px 18px;font-size:14px;color:#64748b;width:45%;">${label}</td><td style="padding:7px 18px;font-size:14px;font-weight:600;${extra}">${value}</td></tr>`;
  const counsellor = d.counsellor?.name ? `
  <tr><td style="padding:22px 28px 4px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e1e8f2;border-radius:10px;">
      <tr>
        <td style="padding:14px 18px;font-size:14px;line-height:1.5;">
          <div style="color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:.6px;font-weight:700;">Your counsellor</div>
          <div style="font-weight:700;color:#051D64;font-size:15px;margin-top:2px;">${esc(d.counsellor.name)}</div>
          ${d.counsellor.phone ? `<div style="color:#475569;">${esc(d.counsellor.phone)}</div>` : ''}
        </td>
        ${wa ? `<td align="right" style="padding:14px 18px;"><a href="https://wa.me/${wa}" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:10px 16px;border-radius:8px;">WhatsApp</a></td>` : ''}
      </tr>
    </table>
  </td></tr>` : '';
  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Seat Reservation Confirmation</title></head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:Segoe UI,Arial,Helvetica,sans-serif;color:#1e293b;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;">
  <tr><td align="center" style="padding:22px 24px 18px;border-bottom:1px solid #e8edf5;">
    <img src="${LOGO}" alt="CodeBegun" width="170" style="display:block;height:auto;border:0;">
  </td></tr>
  <tr><td style="background:#051D64;padding:30px 28px 28px;" align="center">
    <div style="display:inline-block;background:#359AAD;color:#ffffff;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;padding:6px 14px;border-radius:20px;">Seat confirmed</div>
    <h1 style="margin:14px 0 6px;color:#ffffff;font-size:26px;line-height:1.3;font-weight:700;">Your seat is reserved, ${esc(firstName(name))}! 🎉</h1>
    <p style="margin:0;color:#c7d3f2;font-size:15px;line-height:1.5;">${esc(course)} Program at CodeBegun</p>
  </td></tr>
  <tr><td style="padding:26px 28px 6px;font-size:15px;line-height:1.65;">
    <p style="margin:0 0 12px;">Dear ${esc(name)},</p>
    <p style="margin:0;">We are glad to inform you that your <strong>seat has been successfully reserved</strong> for the upcoming <strong>${esc(course)} Program</strong>. Please make sure to attend classes <strong>from Day 1</strong>.</p>
  </td></tr>
  <tr><td style="padding:18px 28px 4px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f8fc;border:1px solid #e1e8f2;border-radius:10px;">
      <tr><td colspan="2" style="padding:14px 18px 6px;font-size:13px;font-weight:700;color:#051D64;text-transform:uppercase;letter-spacing:.6px;">Reservation details</td></tr>
      ${row('Program', esc(course))}
      ${row('Batch timings', 'Updates are coming on your WhatsApp')}
      ${row('Reservation amount paid', rupees(d.amountPaid), 'color:#0f7a4f;')}
      ${row('Reference', esc(d.ref)).replace(/padding:7px 18px;/g, 'padding:7px 18px 14px;')}
    </table>
  </td></tr>
  <tr><td style="padding:22px 28px 4px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-left:4px solid #359AAD;background:#effafb;border-radius:0 10px 10px 0;">
      <tr><td style="padding:16px 18px;">
        <div style="font-size:15px;font-weight:700;color:#051D64;margin-bottom:10px;">Your 3-day trial period</div>
        <table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.55;">
          <tr><td valign="top" style="padding:0 10px 8px 0;color:#359AAD;font-weight:700;">1</td><td style="padding-bottom:8px;">The <strong>first 3 days</strong> of classes are a trial period.</td></tr>
          <tr><td valign="top" style="padding:0 10px 8px 0;color:#359AAD;font-weight:700;">2</td><td style="padding-bottom:8px;">If you are not satisfied during this period, your <strong>seat reservation amount is refundable</strong>.</td></tr>
          <tr><td valign="top" style="padding:0 10px 8px 0;color:#359AAD;font-weight:700;">3</td><td style="padding-bottom:8px;">If you are satisfied and we see your interest and dedication, you continue the program by <strong>paying the remaining fee</strong> after the trial.</td></tr>
          <tr><td valign="top" style="padding:0 10px 0 0;color:#b45309;font-weight:700;">!</td><td style="color:#92400e;">No refund is possible if you do not attend <strong>all of the first 3 days</strong>.</td></tr>
        </table>
      </td></tr>
    </table>
  </td></tr>
  ${counsellor}
  <tr><td style="padding:22px 28px 26px;font-size:15px;line-height:1.65;">
    <p style="margin:0 0 12px;">If you have any questions, just reply to this email${d.counsellor?.name ? ' or message your counsellor' : ''}.</p>
    <p style="margin:0 0 16px;"><strong>Welcome to CodeBegun</strong>, we're excited to have you on board!</p>
    <p style="margin:0;">Best regards,<br><strong>Team CodeBegun</strong></p>
  </td></tr>
  <tr><td style="background:#051D64;padding:16px 24px;" align="center">
    <p style="margin:0;color:#c7d3f2;font-size:12px;line-height:1.6;">CodeBegun · Software Training &amp; Career Solutions<br>You received this because you reserved a seat with CodeBegun.</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
  const text = [
    `Dear ${name},`, '',
    `Your seat has been successfully reserved for the upcoming ${course} Program at CodeBegun. Please attend classes from Day 1.`, '',
    `Program: ${course}`, 'Batch timings: updates are coming on your WhatsApp', `Reservation amount paid: ${rupees(d.amountPaid)}`, `Reference: ${d.ref}`, '',
    'Your 3-day trial period:',
    '1. The first 3 days of classes are a trial period.',
    '2. If you are not satisfied during this period, your seat reservation amount is refundable.',
    '3. If you are satisfied, you continue the program by paying the remaining fee after the trial.',
    '!  No refund is possible if you do not attend all of the first 3 days.', '',
    ...(d.counsellor?.name ? [`Your counsellor: ${d.counsellor.name}${d.counsellor.phone ? `, ${d.counsellor.phone}` : ''}`, ''] : []),
    'Welcome to CodeBegun, we are excited to have you on board!', '', 'Best regards,', 'Team CodeBegun',
  ].join('\n');
  return { subject: `Seat Reservation Confirmation – ${course}`, html, text };
}

/** For tests: the mailer is swapped out. */
export const seatMailer = {
  send: async (tenantId: string, to: string, subject: string, html: string): Promise<boolean> => {
    const { EmailService } = await import('./emailService');
    return new EmailService(tenantId).sendGenericEmail(to, subject, html);
  },
};

export interface SeatSendOutcome { sent: boolean; to: string; error?: string }

/**
 * Send (or resend) the confirmation for a lead that has its details saved. Records the result on the
 * lead and in its timeline. Never throws.
 */
export async function sendSeatConfirmation(tenantId: string, leadId: any, actorId: string, overrideEmail?: string): Promise<SeatSendOutcome> {
  const lead: any = await Lead.findOne({ _id: oid(leadId), tenantId: oid(tenantId) }).select('name email assignedTo seatConfirmation').lean();
  const sc = lead?.seatConfirmation;
  const to = String(overrideEmail || sc?.email || lead?.email || '').trim().toLowerCase();
  if (!lead || !sc?.amountPaid || !sc?.course) return { sent: false, to, error: 'No seat reservation details on this lead' };
  if (!EMAIL.test(to)) return { sent: false, to, error: 'No valid email address' };

  const ownerId = lead.assignedTo || actorId;
  const owner: any = ownerId ? await User.findOne({ _id: ownerId, tenantId: oid(tenantId) }).select('firstName lastName phone isSystemUser').lean() : null;
  const counsellor = owner && !owner.isSystemUser ? { name: `${owner.firstName || ''} ${owner.lastName || ''}`.trim(), phone: owner.phone } : null;
  const mail = seatConfirmationEmail({ name: lead.name || 'Student', course: sc.course, amountPaid: sc.amountPaid, ref: sc.ref || seatRef(lead._id), counsellor });

  let ok = false; let error: string | undefined;
  try { ok = await seatMailer.send(tenantId, to, mail.subject, mail.html); if (!ok) error = 'The email service did not accept it'; }
  catch (e: any) { error = String(e?.message || 'Email failed').slice(0, 300); }

  const now = new Date();
  const resend = !!sc.sentAt;
  await Lead.updateOne({ _id: lead._id }, {
    $set: {
      'seatConfirmation.email': to,
      ...(ok ? { 'seatConfirmation.sentAt': now, 'seatConfirmation.sentBy': oid(actorId), 'seatConfirmation.error': null } : { 'seatConfirmation.error': error, 'seatConfirmation.failedAt': now }),
    },
    $inc: { 'seatConfirmation.attempts': 1 },
    $push: { activities: {
      type: 'email', createdBy: oid(actorId), createdAt: now,
      description: ok
        ? `📧 Seat reservation confirmation ${resend ? 're' : ''}sent to ${to} (${rupees(sc.amountPaid)} paid, ${sc.course})`
        : `⚠️ Seat reservation confirmation to ${to} failed: ${error}`,
      metadata: { seatConfirmation: true, to, ok, resend },
    } },
  });
  return ok ? { sent: true, to } : { sent: false, to, error };
}
