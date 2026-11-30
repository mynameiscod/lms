# HR Letters — offer, appointment, hike/promotion, experience/relieving

Status: DESIGN (not built). Owner decisions taken 2026-11-30.

## Decisions

| Question | Decision |
| --- | --- |
| Who receives | **Both**: a new candidate (not yet in Employees) or an existing employee |
| Acceptance | **E-sign + WhatsApp code**: typed or drawn signature, confirmed by OTP; signed PDF records date, time and IP |
| Salary | **Automatic breakup from CTC**, with percentages set once in settings and editable per letter |
| Letters | Offer, Appointment/joining, Hike/promotion, Experience/relieving |
| Approval | **Admin approves first**: HR prepares → a Tenant Admin approves → then it can be sent |
| Look | **Built-in letterhead**: logo, company name, address, footer, and the signatory's name, title and signature image |
| On accept (new candidate) | Create the employee (status Probation) · ask for documents on the same link · WhatsApp to HR · auto-send the appointment letter on the joining date |

## What is reused

- **Employee module**: `Employee` (role, CTC, joining date, manager, addresses, `documents[]`, `compensationHistory`, `roleHistory`) and `EmployeeFile` (storage for PDFs and uploaded documents).
- **pdfkit**, already used by placement agreements, certificates and reports.
- **SignaturePad** (`client/src/components/agreements/SignaturePad.tsx`) from Terms & Agreements.
- **WhatsApp OTP** (`assessmentOtpService.sendOtp/verifyOtp`), as used by the placement agreement e-sign.
- **Messaging**: `sendByPurpose` for WhatsApp (purpose keys, so the admin maps a Meta template once) and `emailService` for email with the PDF attached.
- Permission registry and menu rules, as with every module (`manage_hr_letters`, `approve_hr_letters`).

## Data

**LetterTemplate**: tenantId, type (`offer|appointment|hike|experience|relieving`), name, body (rich text with `{{placeholders}}`), includeSalaryTable, requiresAcceptance (default true for offer, false for the others), signatory {name, title, signatureFileId}, active.

**HrLetterSettings** (one per tenant): letterhead {logoFileId, companyName, address, cin/gst, footer}, salaryBreakup [{component, basis: `ctc|basic|fixed|remainder`, percent|amount, monthly}] (Basic 40% CTC, HRA 50% Basic, Special = remainder, employer PF and so on), offerValidDays (default 7), reminderDays, hrNotifyPhones[].

**HrLetter**: tenantId, type, templateId, employeeId (nullable) **or** candidate {name, email, phone, address}, fields snapshot (designation, department, CTC, joining date, location, manager, probation months, notice days, and for hikes previous/new CTC with effective date), salaryRows (frozen at approval), bodyRendered, status:

```
draft → pending_approval → approved → sent → viewed → accepted | declined | expired
                      ↘ rejected (back to draft, with a note)        ↘ withdrawn (by admin)
```

It also records: approvals [{by, at, note}], sentVia [email, whatsapp], token (hashed, public link), viewedAt, signature {typedName, imageFileId, ip, userAgent, otpVerifiedAt}, declineReason, pdfFileId (the issued copy), signedPdfFileId (with signature page), candidateDocs [{kind, fileId}], createdEmployeeId and an audit trail.

## Screens

**Admin: Employees → Letters** (new tab)
- List with filters (type, status, month) and status chips; Needs approval count for approvers.
- **New letter**: pick type → pick an employee **or** enter a new candidate → fields fill from the employee/template → salary table calculated from CTC (editable) → live PDF preview → **Submit for approval**.
- **Approve/Reject** (approver only), with a note. Edits after approval send it back for approval.
- **Send** (email with PDF + WhatsApp link), Resend/remind, Withdraw, Download PDF, Download signed PDF.
- Templates and Settings (letterhead, signatory, salary breakup %, validity, HR WhatsApp numbers).
- On the employee profile: a "Letters" section listing every letter issued to that person.

**Public: /letters/:token** (no login)
- Shows the letter (PDF-style page) → **Accept** (type name or draw signature → WhatsApp code → done) or **Decline** (reason).
- Offer from a new candidate: after accepting → **Upload documents** step (PAN, Aadhaar, photo, bank details/cancelled cheque, previous relieving letter; each optional/required as set in settings).
- Expired or withdrawn links show a clear message.

## Automation

- **Accepted offer, new candidate** → create `Employee` (status `probation`, designation, department, CTC, joining date, manager, contact), add `roleHistory`/`compensationHistory` 'joining' entries, attach the signed PDF and uploaded documents to `documents[]`, and notify HR on WhatsApp. Duplicate guard: same phone/email → link to the existing employee instead of creating one.
- **Accepted offer, existing employee** → attach the signed PDF and notify HR.
- **Accepted hike/promotion** (if acceptance is required) → *suggest* the compensation/role history entry. The admin confirms it; salary history is never written silently.
- **Joining date** (daily job, 9 AM IST) → an approved appointment template is filled in and sent automatically to people who joined from an accepted offer. It still passes approval: the job creates it already approved only if the settings say "auto-approve appointment letters"; otherwise it waits in Needs approval.
- Offers past `offerValidDays` → `expired`; reminder on day N (settings).

## Safety

- Salary and personal details are visible only to `manage_hr_letters`/`approve_hr_letters` holders.
- Public link: random 32-byte token (stored hashed), expires, works only for that letter; OTP is sent to the phone on the letter, never one typed in on the page.
- The issued PDF is frozen at send time. The signed PDF adds a signature page (name, image, timestamp, IP, OTP-verified phone, letter hash), so later template edits never change a sent letter.
- Every action (create, approve, send, view, accept, decline, withdraw) is in the audit trail.
- Files are stored privately (`EmployeeFile`, never public static paths).

## Phases

1. **P1 — Offer letters end to end**: settings (letterhead, signatory, salary %), offer template, create → approve → send (email + WhatsApp) → public view → e-sign + OTP / decline → signed PDF → employee created + documents + HR WhatsApp. Letters tab + profile section. Tests.
2. **P2 — Other letters**: appointment (with joining-date auto-send), hike/promotion (prefilled from compensation history), experience/relieving (prefilled on exit). Reminders and expiry.
3. **P3 — Polish**: bulk send (e.g. 10 interns at once), letter numbering (CB/HR/2026/001), Word/PDF export of templates, analytics (offers sent vs accepted).

## Needs from the owner before P1 goes live

- Logo, registered company name and address, footer line (CIN/GST if wanted).
- Signatory name, title and a signature image (PNG with a transparent background).
- The offer letter wording you use today (or I draft a standard one to edit).
- Salary breakup percentages (or start with the standard: Basic 40% of CTC, HRA 50% of Basic, employer PF 12% of Basic capped, Special allowance = remainder).
- A Meta-approved WhatsApp template for "your letter is ready" with a URL button (I can draft it in WhatsApp Templates). Until approved, letters go by email only.

## P1 as built (2026-11-30)

- **Where:** Employees → **Offer Letters** (`/employees/letters`), also a button on the Employees page and a **Letters** tab on each employee profile. The person's page is `/letters/:token` (no login).
- **Permissions:** `manage_hr_letters` (prepare, edit, send, templates, settings) and `approve_hr_letters` (approve / send back). Tenant admins get both by default; give an HR executive only `manage_hr_letters` so someone else approves.
- **Server:** `models/HrLetter.ts` (HrLetterSettings, HrLetterTemplate, HrLetter), `services/hrLetterService.ts`, `services/hrLetterPdf.ts`, `routes/hrLetterRoutes.ts` (`/api/v1/hr-letters`, `/api/v1/public/letters`). Files (logo, signature, issued and signed PDFs, joining documents) are `EmployeeFile` (new kind `letter`).
- **Flow:** draft → submit → approve (or send back with a note) → send (email with PDF + WhatsApp link, or "Copy link instead") → viewed → accept (exact name + code to their mobile + optional drawn signature) or decline (reason). Editing an approved letter puts it back to draft. Sent letters are frozen; resending issues a new link and kills the old one. Offers expire after `offerValidDays`.
- **On accept (new candidate):** employee created (status probation, probation end date, CTC + joining history, manager), or linked to an existing employee with the same phone/email; signed PDF added to their documents; documents uploaded on the same link go to the profile; HR told on WhatsApp/email.
- **WhatsApp purposes:** `HR_LETTER_SENT` (to the person: first name, letter, company, link) and `HR_LETTER_UPDATE` (to HR: person, what happened, letter). Until templates are approved and assigned, letters go by email and HR alerts by email.
- **Not yet (P2):** appointment letter auto-sent on the joining date, hike/promotion and experience/relieving letters, reminders before expiry.
- **Tests:** `server/src/tests/integration/hrLetters.int.test.ts` (20 cases).

## P2 as built (2026-11-30)

- **All five letter types** (offer, appointment, hike/promotion, experience, relieving), each with a ready-made template (created the first time Templates is opened) and its own placeholders: `employee_code`, `previous_ctc`, `hike_percent`, `effective_date`, `previous_designation`, `exit_date`, `tenure`.
- **Prefill from the employee record** (`prefillFromEmployee`): appointment from role/joining/CTC/manager/probation end; hike from the latest `compensationHistory` entry (new + previous CTC, effective date) and, after a promotion, the previous designation from `roleHistory`; experience/relieving from joining and exit dates. A letter never writes to the employee record.
- **Reply or not:** offers always need acceptance; for other types the template decides (`requiresAcceptance`; default on for appointment, off for hike/experience/relieving). A letter that needs no reply has no expiry, shows as "Issued" once sent, and its PDF is filed on the employee's Documents straight away.
- **Required details per type** before approval: offer = designation, joining date, CTC; appointment = designation, joining date; hike = new CTC, effective date; experience/relieving = joining date, last working day.
- **Joining day** (`runJoiningDay`, `jobs/hrLetterCron.ts`, from 9 AM IST): for accepted offers whose joining date is today, prepare the appointment letter once (source `joining_day`). Setting `appointmentOnJoining`: `approval` (default — waits for an approver), `auto` (approves and sends), `off`. HR is told.
- **Reminders** (`runReminders`): one reminder `reminderDaysBefore` days (default 2, 0 = off) before an offer expires, by email and WhatsApp, repeating the same link (the token is kept encrypted as `tokenEnc`). Resending resets it.
- **UI:** menu renamed **HR Letters**; "New letter" chooses the type; list filters by type; profile Letters tab starts any type for that employee.
- **Tests:** 28 integration cases (8 new for P2).
- **Next (P3, not built):** bulk send, Word export of templates, acceptance analytics.
