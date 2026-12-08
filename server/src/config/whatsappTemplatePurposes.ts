/**
 * Every place in the system that sends a WhatsApp template, and the SHAPE of what it sends.
 *
 * Meta validates a send against the named template: the number of body variables, whether a
 * url-button parameter or header image is present. A call site can only use a template it can
 * fill, so assigning a template to a purpose is checked against this list rather than trusted.
 *
 * `settingsKey` is where the assignment is stored (name, `_LANG`, `_BUTTON` suffixes); the
 * send path (assessmentOtpService.templateConfig) already resolves these keys, so assigning a
 * template here needs no change at the call sites.
 */
export interface WaTemplatePurpose {
  key: string;
  label: string;
  module: string;
  settingsKey: string;
  /** What each body variable carries, in order. A template may use FEWER (the tail is dropped). */
  variables: string[];
  /** The call site passes a url-button parameter (so a dynamic URL button can be filled). */
  buttonParam?: string;
  /** The call site passes a header image (so an IMAGE-header template can be filled). */
  headerImage?: boolean;
  /** The call site passes the PDF for a DOCUMENT-header template (a template without one is refused). */
  headerDocument?: boolean;
  /** Meta category this purpose must use; otherwise UTILITY is recommended. */
  requiredCategory?: 'AUTHENTICATION';
  help: string;
}

export const WA_TEMPLATE_PURPOSES: WaTemplatePurpose[] = [
  {
    key: 'OTP', label: 'OTP / verification code', module: 'Sign-up & assessments',
    settingsKey: 'WHATSAPP_OTP_TEMPLATE',
    variables: ['Verification code'], buttonParam: 'Verification code (copy-code button)',
    requiredCategory: 'AUTHENTICATION',
    help: 'Assessment, Tech Battle and CareerPilot sign-up codes. Must be an AUTHENTICATION template with a copy-code button.',
  },
  {
    key: 'NOTIFY', label: 'Tech Battles — approval & reminders', module: 'Tech Battles',
    settingsKey: 'WHATSAPP_NOTIFY_TEMPLATE',
    variables: ['Member name', 'Start time (IST)'], buttonParam: 'Exam token — URL like https://platform.codebegun.com/battles/exam/{{1}}',
    help: 'Sent when a registration is approved and before the battle starts. Also the fallback for any use below with no template of its own.',
  },
  {
    key: 'HACKATHON_PENDING', label: 'Hackathon — payment pending', module: 'Hackathons',
    settingsKey: 'WHATSAPP_TEMPLATE_HACKATHON_PENDING',
    variables: ['Team lead name', 'Team name', 'Hackathon title'], buttonParam: 'Registration code — URL like https://platform.codebegun.com/hackathons/resume/{{1}}',
    help: 'Sent the moment a team registers, with the link back to their unpaid registration.',
  },
  {
    key: 'HACKATHON_CONFIRMED', label: 'Hackathon — registration confirmed', module: 'Hackathons',
    settingsKey: 'WHATSAPP_TEMPLATE_HACKATHON_CONFIRMED',
    variables: ['Member name', 'Team name', 'Hackathon title', 'Date & time', 'Venue'],
    buttonParam: 'Registration code — URL like https://platform.codebegun.com/hackathons/resume/{{1}}',
    headerImage: true,
    help: 'Sent on payment success. An IMAGE header carries the hackathon banner as a poster.',
  },
  {
    key: 'HACKATHON_EXAM_INVITE', label: 'Hackathon exam — invitation', module: 'Hackathon exams',
    settingsKey: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_INVITE',
    variables: ['Candidate name', 'Event title', 'Start time'], buttonParam: 'Exam token — URL like https://platform.codebegun.com/hackathon-exam/{{1}}',
    help: 'Sent when an admin issues exam invitations.',
  },
  {
    key: 'HACKATHON_EXAM_REMINDER', label: 'Hackathon exam — reminder', module: 'Hackathon exams',
    settingsKey: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_REMINDER',
    variables: ['Candidate name', 'Event title', 'Start time'], buttonParam: 'Exam token — URL like https://platform.codebegun.com/hackathon-exam/{{1}}',
    help: 'Fired at each reminder offset before the exam starts.',
  },
  {
    key: 'HACKATHON_EXAM_RESULT', label: 'Hackathon exam — result', module: 'Hackathon exams',
    settingsKey: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_RESULT',
    variables: ['Candidate name', 'Event title', 'Score (e.g. 24/40)'], buttonParam: 'Exam token — URL like https://platform.codebegun.com/hackathon-exam/{{1}}',
    help: 'Sent when an admin publishes results.',
  },
  {
    key: 'PRACTICE_REMINDER', label: 'Daily practice — evening reminder', module: 'Practice Pass',
    settingsKey: 'WHATSAPP_TEMPLATE_PRACTICE_REMINDER',
    variables: ['Student first name', 'Tasks still left today (e.g. "Communication Lab, Coding problem")'],
    help: 'Sent at 7 PM IST to students who have not finished today’s practice tasks. Only sent when a template is assigned here. Keep it UTILITY: a missed-practice reminder is transactional.',
  },
  {
    key: 'INACTIVITY_STUDENT', label: 'Inactivity — nudge to the student', module: 'Student Rules',
    settingsKey: 'WHATSAPP_TEMPLATE_INACTIVITY_STUDENT',
    variables: ['Student first name', 'Days since they last opened the LMS (e.g. 2)', 'Last active date (e.g. 21 Nov 2026)'],
    help: 'Sent in the morning (Student Rules → Inactivity alerts) to a student who has not opened the LMS for the set number of days. Once per spell of inactivity. Keep it UTILITY.',
  },
  {
    key: 'INACTIVITY_TRAINER', label: 'Inactivity — daily list to the trainer', module: 'Student Rules',
    settingsKey: 'WHATSAPP_TEMPLATE_INACTIVITY_TRAINER',
    variables: ['Trainer first name', 'Batch name(s)', 'Number of inactive students', 'Names with days (e.g. "Ravi (3d), Priya (4d)")'],
    help: 'ONE message per trainer, listing the students of their batches who just crossed the trainer threshold. Keep it UTILITY.',
  },
  {
    key: 'INACTIVITY_PARENT', label: 'Inactivity — alert to the parent', module: 'Student Rules',
    settingsKey: 'WHATSAPP_TEMPLATE_INACTIVITY_PARENT',
    variables: ['Parent name (or "Parent")', 'Student name', 'Days since they last opened the LMS', 'Last active date (e.g. 21 Nov 2026)'],
    help: 'Sent to the parent / guardian mobile on the student’s profile once the parent threshold is crossed. Keep it UTILITY and polite.',
  },
  {
    key: 'ACCESS_ENDING', label: 'LMS access — ending soon (to the student)', module: 'Student Rules',
    settingsKey: 'WHATSAPP_TEMPLATE_ACCESS_ENDING',
    variables: ['Student first name', 'Access end date (e.g. 12 Dec 2026)', 'Days left (e.g. 15)'],
    help: 'Sent once per end date, the set number of days before a student’s LMS access ends (Student Rules → Access). Off until switched on there AND a template is assigned here. Keep it UTILITY.',
  },
  {
    key: 'COMMUNICATION_REMINDER', label: 'Communication Coach — daily reminder', module: 'Communication Lab',
    settingsKey: 'WHATSAPP_TEMPLATE_COMMUNICATION_REMINDER',
    variables: ['Student first name', 'Where they are (e.g. "Today: 0 of 3 recordings done")'],
    help: 'Sent at 6 PM IST (not Sundays) to students who have not done a Communication Coach recording today. Only sent when a template is assigned here, so nothing is spent until you assign one. Keep it UTILITY: a practice reminder is transactional. The in-app reminder is always sent, free.',
  },
  {
    key: 'WEEKLY_REPORT', label: 'Weekly learning report', module: 'Reports',
    settingsKey: 'WHATSAPP_TEMPLATE_WEEKLY_REPORT',
    variables: ['Student first name', 'Week (e.g. 22–27 Sep)', 'Practice days (e.g. 4 of 6)', 'Practice attendance (e.g. 72%)', 'Overall score (e.g. 68/100)'],
    help: 'Sent when an admin sends the weekly report with WhatsApp ticked (Weekly Reports page). The full report still goes by email; WhatsApp carries the headline numbers. Keep it UTILITY.',
  },
  {
    key: 'PREP_PACK', label: 'Drive prep pack', module: 'Interview Hub',
    settingsKey: 'WHATSAPP_TEMPLATE_PREP_PACK',
    variables: ['Student first name', 'Company name', 'Drive date (e.g. 10 Oct 2026)', 'Link to the prep pack'],
    help: 'Sent to students who applied to a placement drive — on applying and/or a few days before the drive (Admin → Drives → Interview Experiences → Automation). Email is always free; WhatsApp only when a template is assigned here and WhatsApp is ticked. Keep it UTILITY.',
  },
  {
    key: 'INTERVIEW_EXPERIENCE_INVITE', label: 'Interview experience — invite', module: 'Interview Hub',
    settingsKey: 'WHATSAPP_TEMPLATE_INTERVIEW_EXPERIENCE_INVITE',
    variables: ['Student first name', 'Company name', 'Link to share the experience'],
    help: 'Sent when an admin invites students to share what they were asked in an interview (Admin → Interview Experiences → Invite). Email is always free; WhatsApp only goes out when a template is assigned here. Keep it UTILITY.',
  },
  {
    key: 'OUTPERO_AFTER_HOURS', label: 'CRM — lead arrived after calling hours', module: 'CRM / Leads',
    settingsKey: 'WHATSAPP_TEMPLATE_OUTPERO_AFTER_HOURS',
    variables: ['Lead first name', 'When we will call (e.g. "tomorrow morning")'],
    help: 'Sent once to a lead handed to Outpero outside calling hours (9 AM to 8 PM IST), telling them the team is away and will call from 9 AM. Nothing is sent until a template is assigned here. Keep it UTILITY: it answers their enquiry and has no offer in it. Example: "Hi {{1}}, thank you for your enquiry. Our team is away right now and will call you {{2}} from 9 AM. If you would like to talk sooner, just reply here."',
  },
  {
    key: 'LEAD_WELCOME', label: 'CRM — new lead welcome', module: 'CRM / Leads',
    settingsKey: 'WHATSAPP_TEMPLATE_LEAD_WELCOME',
    variables: ['Lead first name'],
    help: 'Sent to a new lead when "Send WhatsApp welcome" is on for its source. Without a template the welcome goes as plain text, which Meta drops for anyone who has not messaged you first — i.e. almost every ad lead.',
  },
  {
    key: 'LEAD_RESOURCE_PDF', label: 'CRM — send a PDF to a lead (brochure, placements)', module: 'CRM / Leads',
    settingsKey: 'WHATSAPP_TEMPLATE_LEAD_RESOURCE_PDF',
    variables: ['Lead first name', 'What the PDF is (e.g. "Java Full Stack with AI brochure")'],
    headerDocument: true,
    help: 'The one-click Send on a lead, for a PDF, when the lead has not messaged you in the last 24 hours. Needs a DOCUMENT (PDF) header: each send attaches the PDF the counsellor picked; the PDF uploaded with the template is only Meta\'s sample. Keep it UTILITY, e.g. "Hi {{1}}, as discussed on our call, here is the {{2}} from CodeBegun. Reply here if you have any questions."',
  },
  {
    key: 'LEAD_RESOURCE_LINKS', label: 'CRM — send links to a lead (location, Instagram, YouTube…)', module: 'CRM / Leads',
    settingsKey: 'WHATSAPP_TEMPLATE_LEAD_RESOURCE_LINKS',
    variables: ['Lead first name', 'The details, on one line (e.g. "Instagram: https://… · YouTube: https://…")'],
    help: 'The one-click Send on a lead, for the location and social links, when the lead has not messaged you in the last 24 hours. Keep it UTILITY, e.g. "Hi {{1}}, as requested on our call, here are the details: {{2}}. Reply here if you need anything else."',
  },
  {
    key: 'PLACEMENT_PROGRAM_REGISTERED', label: 'Placement Program — registration received', module: 'Placement Program',
    settingsKey: 'WHATSAPP_TEMPLATE_PLACEMENT_PROGRAM_REGISTERED',
    variables: ['Candidate first name'],
    help: 'Sent as soon as someone submits the Placement Program form from an ad. Nothing is sent until a template is assigned here, and the candidate timeline records that. Keep it UTILITY (a factual "we received your registration") — a marketing template is not delivered to most ad leads.',
  },
  {
    key: 'PLACEMENT_INTERVIEW_BOOKED', label: 'Placement Program — interview booked', module: 'Placement Program',
    settingsKey: 'WHATSAPP_TEMPLATE_PLACEMENT_INTERVIEW_BOOKED',
    variables: ['Candidate first name', 'Interview date and time (IST)', 'Meeting link'],
    help: 'Sent when a candidate books their interview. Keep it UTILITY, e.g. "Hi {{1}}, your interview is confirmed for {{2}} IST. Join here: {{3}}". An email with a calendar invite also goes out when the candidate gave an email.',
  },
  {
    key: 'PLACEMENT_INTERVIEW_REMINDER', label: 'Placement Program — interview reminder', module: 'Placement Program',
    settingsKey: 'WHATSAPP_TEMPLATE_PLACEMENT_INTERVIEW_REMINDER',
    variables: ['Candidate first name', 'Interview date and time (IST)', 'Meeting link'],
    help: 'Sent 24 hours and 1 hour before the interview. Same three variables as the booking message. Keep it UTILITY.',
  },
  {
    key: 'LIVE_CLASS_INVITE', label: 'Live class — invitation', module: 'Live Classes',
    settingsKey: 'WHATSAPP_TEMPLATE_LIVE_CLASS_INVITE',
    variables: ['Invitee first name', 'Class title', 'Date and time (IST)', 'Join link'],
    help: 'Sent when a host invites people to a live class. Keep it UTILITY, e.g. "Hi {{1}}, you are invited to the live class {{2}} on {{3}} IST. Join here: {{4}}". The join link is personal and works without logging in. An email with a calendar invite also goes to everyone with an email.',
  },
  {
    key: 'LIVE_CLASS_REMINDER', label: 'Live class — starts soon', module: 'Live Classes',
    settingsKey: 'WHATSAPP_TEMPLATE_LIVE_CLASS_REMINDER',
    variables: ['Invitee first name', 'Class title', 'Date and time (IST)', 'Join link'],
    help: 'Sent about 15 minutes before a live class starts, to everyone invited. Same four variables as the invitation. Keep it UTILITY.',
  },
  {
    key: 'DEMO_BOOKED', label: 'Book a demo — booking confirmed', module: 'CRM: Book a demo',
    settingsKey: 'WHATSAPP_TEMPLATE_DEMO_BOOKED',
    variables: ['Visitor first name', 'Demo title', 'Date and time (IST)', 'Their booking link'],
    help: 'Sent when someone books a demo from the website. Keep it UTILITY, e.g. "Hi {{1}}, your free demo {{2}} is booked for {{3}} IST. Join, reschedule or cancel here: {{4}}". The link is personal and works without logging in.',
  },
  {
    key: 'DEMO_REMINDER', label: 'Book a demo — reminder', module: 'CRM: Book a demo',
    settingsKey: 'WHATSAPP_TEMPLATE_DEMO_REMINDER',
    variables: ['Visitor first name', 'Demo title', 'Date and time (IST)', 'Their booking link'],
    help: 'Sent 1 day and 1 hour before the demo. Same four variables as the confirmation. Keep it UTILITY.',
  },
  {
    key: 'DEMO_UPDATE', label: 'Book a demo — moved, cancelled or missed', module: 'CRM: Book a demo',
    settingsKey: 'WHATSAPP_TEMPLATE_DEMO_UPDATE',
    variables: ['Visitor first name', 'What happened (e.g. "Your demo Java Full Stack on Thu 27 Nov, 7 pm was cancelled")', 'Link to their booking or to pick another slot'],
    help: 'Sent when the institute moves or cancels a demo, or the visitor missed it. Keep it UTILITY, e.g. "Hi {{1}}, {{2}}. Pick a time that suits you here: {{3}}".',
  },
  {
    key: 'PLACEMENT_AGREEMENT_SENT', label: 'Placement Program — agreement to sign', module: 'Placement Program',
    settingsKey: 'WHATSAPP_TEMPLATE_PLACEMENT_AGREEMENT_SENT',
    variables: ['Candidate first name', 'Link to their page'],
    help: 'Sent when an admin sends the agreement. Keep it UTILITY, e.g. "Hi {{1}}, your Placement Program agreement is ready to review and sign: {{2}}".',
  },
  {
    key: 'HR_LETTER_SENT', label: 'HR letters — your letter is ready', module: 'Employees: HR letters',
    settingsKey: 'WHATSAPP_TEMPLATE_HR_LETTER_SENT',
    variables: ['Person first name', 'Letter (e.g. "offer letter")', 'Company name', 'Link to view and respond'],
    help: 'Sent when HR sends an approved letter (offer, appointment, hike, experience, relieving) and as the one reminder before an offer expires. Keep it UTILITY, e.g. "Hi {{1}}, your {{2}} from {{3}} is ready. You can view it here: {{4}}".',
  },
  {
    key: 'HR_LETTER_UPDATE', label: 'HR letters — accepted / declined (to HR)', module: 'Employees: HR letters',
    settingsKey: 'WHATSAPP_TEMPLATE_HR_LETTER_UPDATE',
    variables: ['Person name', 'What happened (e.g. "accepted")', 'Letter (e.g. "Offer letter — Trainer")'],
    help: 'Sent to the HR numbers in Letter settings when someone accepts, declines or uploads joining documents, and on a new joiner\'s joining day. Keep it UTILITY, e.g. "{{1}}: {{2}} ({{3}})."',
  },
];

export const getPurpose = (key: string) =>
  WA_TEMPLATE_PURPOSES.find((p) => p.key === String(key || '').toUpperCase());
