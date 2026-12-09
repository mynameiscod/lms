/**
 * settingsRegistry — the catalogue of configuration that admins can manage from
 * the UI (Platform Settings). Each entry mirrors the old .env key name so the
 * resolver in settingsService can transparently fall back to process.env for any
 * key that hasn't been set in the UI yet.
 *
 * perTenant: true marks keys an individual tenant can override (e.g. their own
 * sender email or WhatsApp number). Everything else is platform-wide only.
 */
export interface SettingDef {
  key: string;
  label: string;
  group: string;          // must match a SettingGroup.id
  isSecret?: boolean;
  type?: 'text' | 'password' | 'number' | 'boolean' | 'select';
  options?: string[];     // for type 'select'
  placeholder?: string;
  help?: string;
  perTenant?: boolean;
}

export interface SettingGroup {
  id: string;
  label: string;
  icon: string;
  description: string;
}

export const SETTING_GROUPS: SettingGroup[] = [
  { id: 'ai',          label: 'AI / LLM',         icon: '🤖', description: 'Anthropic & OpenAI keys, models and pricing used by interviews, assessments, lessons and resume parsing.' },
  { id: 'email',       label: 'Email / SMTP',     icon: '✉️', description: 'Outbound email — Amazon SES (default), Gmail, custom SMTP, or Brevo API. Used for welcome, reset, notifications and receipts. Use “Send test email” after changing anything here.' },
  { id: 'storage',     label: 'Video Storage',    icon: '🎬', description: 'Bunny Stream credentials for class recordings and learning videos.' },
  { id: 'oauth',       label: 'OAuth Providers',  icon: '🔑', description: 'GitHub & LinkedIn OAuth apps used for student account connections and the code playground.' },
  { id: 'messaging',   label: 'Meta / WhatsApp',  icon: '💬', description: 'WhatsApp Cloud API + Meta Lead Ads webhook credentials.' },
  { id: 'integrations',label: 'Other Integrations', icon: '🔌', description: 'Google Ads webhook, UPI and Razorpay payment configuration (learning-plan unlock).' },
  { id: 'placement',   label: 'Placement Outreach', icon: '🤝', description: 'Daily send cap, gap between sends and sender name for the placement-partner outreach pipeline. Todoist token for hot-lead/check-in tasks.' },
  { id: 'interview',   label: 'AI Interview', icon: '🎙️', description: 'Realistic AI mock interviews — natural voice (ElevenLabs) and a talking-head interviewer (D-ID). Leave blank to use the free browser voice + animated avatar.' },
  { id: 'live-classes',label: 'Live Classes (100ms)', icon: '🎥', description: 'Live online / hybrid classes powered by 100ms. Instructor broadcasts, 500+ students watch via HLS, and any student can be brought on stage. Recordings auto-save to Class Hub.' },
  { id: 'communication-lab', label: 'AI Communication Lab', icon: '🎙️', description: 'Daily self-introduction practice — enable/disable, gamification, and recording retention.' },
  { id: 'execution',   label: 'Code Execution',   icon: '⚙️', description: 'Where student code runs, and how many programs may run at once. Changing the sandbox URL takes effect on the next execution — no deploy and no restart — which is what makes moving the sandbox to another host reversible in seconds.' },
];

export const SETTING_DEFS: SettingDef[] = [
  // ── AI / LLM ───────────────────────────────────────────────────────────────
  { key: 'ANTHROPIC_API_KEY', label: 'Anthropic API Key', group: 'ai', isSecret: true, type: 'password', placeholder: 'sk-ant-...', help: 'Powers interview evaluation, assessment generation and interactive lessons (Claude).' },
  { key: 'OPENAI_API_KEY', label: 'OpenAI API Key', group: 'ai', isSecret: true, type: 'password', placeholder: 'sk-...', help: 'Powers resume parsing/scoring, lead AI and AI voice calls (GPT).' },
  { key: 'INTERVIEW_AI_MODEL', label: 'Interview Model', group: 'ai', type: 'text', placeholder: 'claude-sonnet-4-6', help: 'Claude model used for the Interview Module. Leave blank to use the built-in default.' },
  { key: 'ASSESSMENT_GEN_MODEL', label: 'Assessment — Question Gen Model', group: 'ai', type: 'text', placeholder: 'claude-sonnet-4-6' },
  { key: 'ASSESSMENT_DESIGN_MODEL', label: 'Assessment — Exam Designer Model', group: 'ai', type: 'text', placeholder: 'claude-sonnet-4-6' },
  { key: 'ASSESSMENT_ROADMAP_MODEL', label: 'Assessment — Roadmap Model', group: 'ai', type: 'text', placeholder: 'claude-sonnet-4-6' },
  { key: 'GITHUB_API_TOKEN', label: 'GitHub API Token (candidate scoring)', group: 'ai', isSecret: true, type: 'password', placeholder: 'ghp_...', help: 'Optional but recommended. A GitHub personal-access token (public read is enough) raises the API limit from 60→5,000/hr used to score candidates’ public GitHub in the Career DNA assessment.' },
  { key: 'OPENAI_MODEL', label: 'OpenAI Model', group: 'ai', type: 'text', placeholder: 'gpt-4o-mini' },
  { key: 'INTERVIEW_AI_PRICE_IN', label: 'AI Price — Input ($/1M tokens)', group: 'ai', type: 'number', placeholder: '3', help: 'Used to estimate AI cost in analytics. Defaults ≈ Claude Sonnet.' },
  { key: 'INTERVIEW_AI_PRICE_OUT', label: 'AI Price — Output ($/1M tokens)', group: 'ai', type: 'number', placeholder: '15' },

  // ── Email / SMTP ─────────────────────────────────────────────────────────── (per-tenant: sender + SMTP)
  { key: 'EMAIL_SERVICE', label: 'Email Provider', group: 'email', type: 'select', options: ['ses', 'gmail', 'smtp', 'brevo'], placeholder: 'ses', help: 'ses = Amazon SES (platform default, recommended); gmail = Gmail SMTP (port 587); smtp = custom SMTP; brevo = Brevo HTTP API. Leave blank to inherit the platform default (SES).', perTenant: true },
  { key: 'EMAIL_FROM', label: 'From (Name <email>)', group: 'email', type: 'text', placeholder: 'CodeBegun <no-reply@codebegun.com>', help: 'The From header. Per-tenant so each institute can send from its own address.', perTenant: true },
  { key: 'EMAIL_USER', label: 'SMTP / Account Username', group: 'email', type: 'text', placeholder: 'you@gmail.com', perTenant: true },
  { key: 'EMAIL_PASSWORD', label: 'SMTP / App Password', group: 'email', isSecret: true, type: 'password', placeholder: 'app password', perTenant: true },
  { key: 'SMTP_HOST', label: 'SMTP Host', group: 'email', type: 'text', placeholder: 'smtp.yourhost.com', help: 'Only for provider = smtp.', perTenant: true },
  { key: 'SMTP_PORT', label: 'SMTP Port', group: 'email', type: 'number', placeholder: '587', perTenant: true },
  { key: 'SMTP_SECURE', label: 'SMTP Secure (TLS)', group: 'email', type: 'select', options: ['false', 'true'], placeholder: 'false', help: 'true = implicit TLS (465); false = STARTTLS (587).', perTenant: true },
  { key: 'BREVO_API_KEY', label: 'Brevo API Key', group: 'email', isSecret: true, type: 'password', placeholder: 'xkeysib-...', help: 'Only for provider = brevo.', perTenant: true },

  // ── Signup testing ───────────────────────────────────────────────────────── (leave EMPTY in normal operation)
  { key: 'OTP_TEST_NUMBERS', label: 'OTP test numbers (bypass)', group: 'email', type: 'text', placeholder: '9573516868, 9876543210',
    help: '⚠️ Mobiles listed here are shown their OTP on screen instead of receiving it — phone ownership is NOT verified for them. Use only for testing the signup funnel, and CLEAR IT when finished. Empty = normal OTP for everyone.', perTenant: true },

  // ── Amazon SES ───────────────────────────────────────────────────────────── (platform default provider)

  { key: 'SES_REGION', label: 'SES Region', group: 'email', type: 'text', placeholder: 'ap-south-1', help: 'AWS region where the sending domain is verified, e.g. ap-south-1 (Mumbai) or eu-west-1. Must match the region the domain identity lives in — SES identities are per-region.', perTenant: true },
  { key: 'SES_ACCESS_KEY_ID', label: 'SES Access Key ID', group: 'email', type: 'text', placeholder: 'AKIA...', help: 'IAM key with ses:SendEmail. Leave blank to use the machine\'s ambient AWS credentials (instance role).', perTenant: true },
  { key: 'SES_SECRET_ACCESS_KEY', label: 'SES Secret Access Key', group: 'email', isSecret: true, type: 'password', placeholder: 'AWS secret key', perTenant: true },
  { key: 'SES_CONFIGURATION_SET', label: 'SES Configuration Set', group: 'email', type: 'text', placeholder: 'codebegun-events', help: 'Optional but strongly recommended. The configuration set that publishes bounce/complaint events to SNS — without it, hard bounces never reach the suppression list and SES reputation degrades silently.', perTenant: true },

  // ── Video Storage (Bunny) ────────────────────────────────────────────────────
  { key: 'BUNNY_STREAM_API_KEY', label: 'Bunny Stream API Key', group: 'storage', isSecret: true, type: 'password', placeholder: 'bunny api key' },
  { key: 'BUNNY_STREAM_LIBRARY_ID', label: 'Bunny Library ID', group: 'storage', type: 'text', placeholder: '12345' },
  { key: 'BUNNY_STREAM_CDN_HOSTNAME', label: 'Bunny CDN Hostname', group: 'storage', type: 'text', placeholder: 'vz-xxxx.b-cdn.net' },
  { key: 'BUNNY_STORAGE_ZONE', label: 'Bunny Storage Zone Name', group: 'storage', type: 'text', placeholder: 'codebegun-resources', help: 'For the Resource Library (project ZIPs / docs).' },
  { key: 'BUNNY_STORAGE_ACCESSKEY', label: 'Bunny Storage Password (AccessKey)', group: 'storage', isSecret: true, type: 'password', placeholder: 'storage zone password' },
  { key: 'BUNNY_STORAGE_HOSTNAME', label: 'Bunny Storage Hostname', group: 'storage', type: 'text', placeholder: 'storage.bunnycdn.com', help: 'Region endpoint, e.g. storage.bunnycdn.com or sg.storage.bunnycdn.com.' },

  // ── OAuth Providers ──────────────────────────────────────────────────────────
  { key: 'GITHUB_CLIENT_ID', label: 'GitHub Client ID', group: 'oauth', type: 'text', placeholder: 'Iv1....' },
  { key: 'GITHUB_CLIENT_SECRET', label: 'GitHub Client Secret', group: 'oauth', isSecret: true, type: 'password' },
  { key: 'GITHUB_CALLBACK_URL', label: 'GitHub Callback URL', group: 'oauth', type: 'text', placeholder: 'https://platform.codebegun.com/api/v1/oauth/github/callback' },
  { key: 'LINKEDIN_CLIENT_ID', label: 'LinkedIn Client ID', group: 'oauth', type: 'text' },
  { key: 'LINKEDIN_CLIENT_SECRET', label: 'LinkedIn Client Secret', group: 'oauth', isSecret: true, type: 'password' },
  { key: 'LINKEDIN_CALLBACK_URL', label: 'LinkedIn Callback URL', group: 'oauth', type: 'text', placeholder: 'https://platform.codebegun.com/api/v1/oauth/linkedin/callback' },

  // ── Meta / WhatsApp ──────────────────────────────────────────────────────────
  { key: 'WHATSAPP_ACCESS_TOKEN', label: 'WhatsApp Access Token', group: 'messaging', isSecret: true, type: 'password', perTenant: true },
  { key: 'WHATSAPP_PHONE_NUMBER_ID', label: 'WhatsApp Phone Number ID', group: 'messaging', type: 'text', perTenant: true },
  { key: 'WHATSAPP_BUSINESS_ACCOUNT_ID', label: 'WhatsApp Business Account ID', group: 'messaging', type: 'text', perTenant: true, placeholder: '104567890123456', help: 'Needed to create and sync message templates from the LMS (Admin → WhatsApp Templates). Meta Business Manager → WhatsApp Accounts → the account → Account ID. The access token must also carry the whatsapp_business_management permission.' },
  { key: 'WHATSAPP_COST_PER_MESSAGE_INR', label: 'WhatsApp cost per message (₹)', group: 'messaging', type: 'number', perTenant: true, placeholder: '0.13', help: 'Used only to show admins an estimate before they send reminders or weekly reports. Meta bills per message by category (Utility is far cheaper than Marketing) — set it to what your invoice shows.' },
  { key: 'META_APP_ID', label: 'Meta App ID', group: 'messaging', type: 'text', help: 'Only used to upload the sample image when creating a template with an IMAGE header. Looked up from the access token when blank.' },
  { key: 'WHATSAPP_VERIFY_TOKEN', label: 'WhatsApp Webhook Verify Token', group: 'messaging', type: 'text', placeholder: 'codebegun_whatsapp_verify' },
  { key: 'WHATSAPP_OTP_TEMPLATE', label: 'WhatsApp OTP Template Name', group: 'messaging', type: 'text' },
  { key: 'WHATSAPP_OTP_TEMPLATE_LANG', label: 'OTP Template Language', group: 'messaging', type: 'text', placeholder: 'en' },
  { key: 'WHATSAPP_NOTIFY_TEMPLATE', label: 'WhatsApp Notify Template Name', group: 'messaging', type: 'text', help: 'Approved template used for Tech Battle approvals and reminders. Body takes TWO variables — {{1}} the member’s name, {{2}} the start time — and an optional dynamic url button carrying their exam token. Required to reach people who have not messaged you: Meta rejects plain text to cold users.' },
  { key: 'WHATSAPP_NOTIFY_TEMPLATE_LANG', label: 'Notify Template Language', group: 'messaging', type: 'text', placeholder: 'en', help: 'Exactly as Meta shows it — "en" and "en_US" are different templates, and a mismatch fails every send.' },
  { key: 'WHATSAPP_NOTIFY_TEMPLATE_BUTTON', label: 'Notify Template Has URL Button', group: 'messaging', type: 'text', placeholder: 'true', help: 'Leave as "true" when the template has a DYNAMIC url button (the exam link) — its variable is then sent with each message. Set "false" for a template with a static button or no button; sending a button parameter to a template that has none fails with error 132000.' },

  // Per-purpose templates. Meta validates parameter count against the template you name, so
  // messages with different shapes cannot share one slot; each purpose points at its own
  // approved template and falls back to WHATSAPP_NOTIFY_TEMPLATE when left blank.
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_PENDING', label: 'Hackathon — Payment Pending Template', group: 'messaging', type: 'text', perTenant: true, placeholder: 'hackathon_payment_pending', help: 'Sent the moment a team registers, carrying the link back to their unpaid registration. Body takes THREE variables — {{1}} team lead’s name, {{2}} team name, {{3}} hackathon title — plus a dynamic url button carrying the registration code. Keep this template in the UTILITY category: an image header can reclassify it as Marketing, and Marketing messages are withheld from anyone opted out.' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_PENDING_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en', help: 'Exactly as Meta lists it — "en" and "en_US" are different templates and a mismatch fails every send. Defaults to "en".' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_CONFIRMED', label: 'Hackathon — Registration Confirmed Template', group: 'messaging', type: 'text', perTenant: true, placeholder: 'hackathon_registration_confirmed', help: 'Sent on payment success. Body takes FIVE variables — {{1}} name, {{2}} team, {{3}} hackathon, {{4}} date and time, {{5}} venue — plus a dynamic url button carrying the registration code (the code is deliberately NOT in the body). Approve it with an IMAGE header and the hackathon’s banner is sent as the poster.' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_CONFIRMED_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  // ── Hackathon exam: invite, reminders, results ───────────────────────────────
  // Resolved by purpose in assessmentOtpService.templateConfig as
  // WHATSAPP_TEMPLATE_<PURPOSE>, so these names must match the purposes the exam
  // notifier sends: hackathon_exam_invite / _reminder / _result. Each takes the SAME
  // three body variables and a dynamic url button carrying the candidate's own exam
  // token, so one approved shape covers all three.
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_INVITE', label: 'Exam — Invitation Template', group: 'messaging', type: 'text', perTenant: true, placeholder: 'hackathon_exam_invite', help: 'Sent when an admin issues exam invitations. Body takes THREE variables — {{1}} the candidate’s name, {{2}} the event title, {{3}} the start time — plus a dynamic url button carrying that candidate’s exam token. Keep it in the UTILITY category: an exam link is not marketing, and a Marketing template is withheld from anyone who has opted out, which locks them out of the exam.' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_INVITE_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en', help: 'Exactly as Meta lists it — "en" and "en_US" are different templates and a mismatch fails every send. Defaults to "en".' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_REMINDER', label: 'Exam — Reminder Template', group: 'messaging', type: 'text', perTenant: true, placeholder: 'hackathon_exam_reminder', help: 'Fired at each configured reminder offset before the start. Same three variables and the same url button as the invitation, so the invitation template can be duplicated and reworded. Each offset fires once per candidate however often the scheduler ticks.' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_REMINDER_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_RESULT', label: 'Exam — Result Template', group: 'messaging', type: 'text', perTenant: true, placeholder: 'hackathon_exam_result', help: 'Sent when an admin publishes results. Body takes THREE variables, but the third is the SCORE as "24/40" rather than a time — the same template shape, different meaning, so word it for a score.' },
  { key: 'WHATSAPP_TEMPLATE_HACKATHON_EXAM_RESULT_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_LEAD_WELCOME', label: 'CRM — New Lead Welcome Template', group: 'messaging', type: 'text', perTenant: true, help: 'Approved template sent to a new lead when "Send WhatsApp welcome" is on for its source. Body takes ONE variable — {{1}} the lead’s first name. Without it the welcome goes as plain text, which Meta drops for leads who have not messaged you. Easiest to set from Admin → WhatsApp Templates → Where used.' },
  { key: 'WHATSAPP_TEMPLATE_LEAD_WELCOME_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_PROGRAM_REGISTERED', label: 'Placement Program — Registration Received Template', group: 'messaging', type: 'text', perTenant: true, help: 'Sent when someone submits the Placement Program form. Body takes ONE variable — {{1}} the candidate’s first name. Keep it UTILITY. Easiest to set from Admin → WhatsApp Templates → Where used.' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_PROGRAM_REGISTERED_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_INTERVIEW_BOOKED', label: 'Placement Program — Interview Booked Template', group: 'messaging', type: 'text', perTenant: true, help: 'Three variables: {{1}} first name, {{2}} date and time (IST), {{3}} meeting link. Keep it UTILITY. Set from Admin → WhatsApp Templates → Where used.' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_INTERVIEW_BOOKED_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_INTERVIEW_REMINDER', label: 'Placement Program — Interview Reminder Template', group: 'messaging', type: 'text', perTenant: true, help: 'Sent 24 h and 1 h before. Same three variables as the booking message. Keep it UTILITY.' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_INTERVIEW_REMINDER_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_LIVE_CLASS_INVITE', label: 'Live Class — Invitation Template', group: 'messaging', type: 'text', perTenant: true, help: 'Four variables: {{1}} first name, {{2}} class title, {{3}} date and time (IST), {{4}} join link. Keep it UTILITY. Set from Admin → WhatsApp Templates → Where used.' },
  { key: 'WHATSAPP_TEMPLATE_LIVE_CLASS_INVITE_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_LIVE_CLASS_REMINDER', label: 'Live Class — Starts Soon Template', group: 'messaging', type: 'text', perTenant: true, help: 'Sent about 15 minutes before the class. Same four variables as the invitation. Keep it UTILITY.' },
  { key: 'WHATSAPP_TEMPLATE_LIVE_CLASS_REMINDER_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_DEMO_BOOKED', label: 'Book a Demo — Booking Confirmed Template', group: 'messaging', type: 'text', perTenant: true, help: 'Four variables: {{1}} first name, {{2}} demo title, {{3}} date and time (IST), {{4}} booking link. Keep it UTILITY. Set from Admin → WhatsApp Templates → Where used.' },
  { key: 'WHATSAPP_TEMPLATE_DEMO_BOOKED_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_DEMO_REMINDER', label: 'Book a Demo — Reminder Template', group: 'messaging', type: 'text', perTenant: true, help: 'Sent 1 day and 1 hour before. Same four variables as the confirmation. Keep it UTILITY.' },
  { key: 'WHATSAPP_TEMPLATE_DEMO_REMINDER_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_DEMO_UPDATE', label: 'Book a Demo — Moved / Cancelled / Missed Template', group: 'messaging', type: 'text', perTenant: true, help: 'Three variables: {{1}} first name, {{2}} what happened, {{3}} link. Keep it UTILITY.' },
  { key: 'WHATSAPP_TEMPLATE_DEMO_UPDATE_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_AGREEMENT_SENT', label: 'Placement Program — Agreement To Sign Template', group: 'messaging', type: 'text', perTenant: true, help: 'Two variables: {{1}} first name, {{2}} link to their page. Keep it UTILITY.' },
  { key: 'WHATSAPP_TEMPLATE_PLACEMENT_AGREEMENT_SENT_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_HR_LETTER_SENT', label: 'HR Letters — Your Letter Is Ready Template', group: 'messaging', type: 'text', perTenant: true, help: 'Four variables: {{1}} first name, {{2}} letter, {{3}} company, {{4}} link. Keep it UTILITY.' },
  { key: 'WHATSAPP_TEMPLATE_HR_LETTER_SENT_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'WHATSAPP_TEMPLATE_HR_LETTER_UPDATE', label: 'HR Letters — Accepted / Declined (To HR) Template', group: 'messaging', type: 'text', perTenant: true, help: 'Three variables: {{1}} person, {{2}} what happened, {{3}} letter. Keep it UTILITY.' },
  { key: 'WHATSAPP_TEMPLATE_HR_LETTER_UPDATE_LANG', label: '↳ Language', group: 'messaging', type: 'text', perTenant: true, placeholder: 'en' },
  { key: 'META_PIXEL_ID', label: 'Meta Pixel / Dataset ID (Conversions API)', group: 'messaging', type: 'text', perTenant: true, placeholder: '1234567890123456', help: 'Events Manager → Data sources → your pixel → Settings. With the token below, the Placement Program sends Paid, Interview attended and Selected to Meta so ads optimise for real candidates.' },
  { key: 'META_CAPI_ACCESS_TOKEN', label: 'Meta Conversions API Access Token', group: 'messaging', type: 'password', isSecret: true, perTenant: true, help: 'Events Manager → your pixel → Settings → Conversions API → Generate access token.' },
  { key: 'META_CAPI_TEST_EVENT_CODE', label: 'Meta Test Event Code (optional)', group: 'messaging', type: 'text', perTenant: true, placeholder: 'TEST12345', help: 'Only while testing: events then appear under Events Manager → Test events. Clear it when done.' },
  // ── Meta CRM conversion events (Conversion Leads) + ad spend — managed on /meta-sync ──
  { key: 'META_CRM_MODE', label: 'Meta CRM events — mode', group: 'messaging', type: 'text', perTenant: true, placeholder: 'off',
    help: '"off" (default) sends nothing and queues nothing; "test" sends with the test event code; "live" sends real events. Only Meta Lead Ads leads are sent.' },
  { key: 'META_CRM_DATASET_ID', label: 'Meta CRM dataset ID', group: 'messaging', type: 'text', perTenant: true, placeholder: '1234567890123456',
    help: 'Events Manager → Data sources → the CRM dataset connected to your Lead Ads Page → Settings → Dataset ID.' },
  { key: 'META_CRM_ACCESS_TOKEN', label: 'Meta CRM events access token', group: 'messaging', type: 'password', isSecret: true, perTenant: true,
    help: 'Events Manager → the dataset → Settings → Conversions API → Generate access token (or a system-user token with ads_management on the dataset).' },
  { key: 'META_CRM_TEST_EVENT_CODE', label: 'Meta CRM test event code', group: 'messaging', type: 'text', perTenant: true, placeholder: 'TEST12345',
    help: 'Used only in "test" mode. Events Manager → the dataset → Test events.' },
  { key: 'META_CRM_SOURCE_NAME', label: 'CRM name sent to Meta', group: 'messaging', type: 'text', perTenant: true, placeholder: 'CodeBegun LMS',
    help: 'custom_data.lead_event_source — the name of the CRM the lead stages come from.' },
  { key: 'META_WEBSITE_EVENTS', label: 'Meta events for website leads', group: 'messaging', type: 'text', perTenant: true, placeholder: 'off',
    help: '"on" sends website enquiries (a "Lead" when the form arrives, then each stage) to the same dataset, matched by the browser ids the website sends. Default "off". Follows the CRM events mode (off/test/live).' },
  { key: 'META_WEBSITE_REQUIRE_CONSENT', label: 'Website leads: only with ad-cookie consent', group: 'messaging', type: 'text', perTenant: true, placeholder: 'true',
    help: '"true" (default) sends a website lead to Meta only if the visitor accepted advertising cookies on the website. "false" sends every website lead the website passed Meta data for.' },
  { key: 'META_AD_ACCOUNT_ID', label: 'Meta ad account ID (spend sync)', group: 'messaging', type: 'text', perTenant: true, placeholder: 'act_1234567890',
    help: 'Business settings → Accounts → Ad accounts. With or without the act_ prefix.' },
  { key: 'META_ADS_ACCESS_TOKEN', label: 'Meta ads read token (spend sync)', group: 'messaging', type: 'password', isSecret: true, perTenant: true,
    help: 'A system-user token with ads_read on the ad account (Business settings → System users → Generate token).' },
  // ── OpenAI (ChatGPT) Ads conversions — docs/integration/openai-ads-deployment.md ──
  { key: 'OPENAI_ADS_CONVERSION_ENABLED', label: 'OpenAI Ads conversions — on', group: 'messaging', type: 'text', perTenant: true, placeholder: 'false',
    help: '"true" sends lead_created for new website leads from ChatGPT ads (with the visitor\'s advertising consent). Default "false": nothing is queued or sent.' },
  { key: 'OPENAI_ADS_PIXEL_ID', label: 'OpenAI Ads Pixel ID', group: 'messaging', type: 'text', perTenant: true, placeholder: 'MCqNyCjDhNdXTixTw8J4F2',
    help: 'Ads Manager → Conversions → your data source. Sent as ?pid= on each request.' },
  { key: 'OPENAI_ADS_CONVERSION_API_KEY', label: 'OpenAI Ads Conversions API key', group: 'messaging', type: 'password', isSecret: true, perTenant: true,
    help: 'The Conversions API key (Ads Manager → Conversions), not the Advertiser API key. Stored encrypted; never shown again.' },
  { key: 'OPENAI_ADS_CONVERSION_API_URL', label: 'OpenAI Ads Conversions API URL', group: 'messaging', type: 'text', perTenant: true, placeholder: 'https://bzr.openai.com/v1/events',
    help: 'Leave empty for the default. Only https openai.com addresses are accepted.' },
  { key: 'OPENAI_ADS_VALIDATE_ONLY', label: 'OpenAI Ads — validation-only', group: 'messaging', type: 'text', perTenant: true, placeholder: 'true',
    help: '"true" (default) sends validate_only: OpenAI checks events and stores nothing. "false" sends real conversions.' },
  { key: 'OPENAI_ADS_REQUEST_TIMEOUT_MS', label: 'OpenAI Ads — request timeout (ms)', group: 'messaging', type: 'number', perTenant: true, placeholder: '10000' },
  { key: 'OPENAI_ADS_MAX_RETRIES', label: 'OpenAI Ads — retries after the first attempt', group: 'messaging', type: 'number', perTenant: true, placeholder: '5' },
  { key: 'OPENAI_ADS_TENANT_ID', label: 'OpenAI Ads — institute id', group: 'messaging', type: 'text', placeholder: '(the platform owner)',
    help: 'The one institute whose leads may go to this Pixel. Empty = the platform owner. Leads of every other institute are never sent.' },
  { key: 'HACKATHON_DEFAULT_POSTER_URL', label: 'Hackathon — Default Poster URL', group: 'messaging', type: 'text', perTenant: true, placeholder: 'https://platform.codebegun.com/uploads/hackathon-default.jpg', help: 'Used as the WhatsApp confirmation image when an event has no banner of its own. The confirmed template was approved WITH an image header, and Meta rejects that template if no image is supplied — so without this, an event whose banner was never filled in fails every confirmation. Must be a public https JPEG or PNG under 5 MB: Meta fetches it from their own servers, with no login.' },
  // ── Code execution ────────────────────────────────────────────────────────
  { key: 'PISTON_URL', label: 'Sandbox URL', group: 'execution', type: 'text', placeholder: 'http://piston:2000/api/v2',
    help: 'Where student code is executed. `http://piston:2000/api/v2` is the sandbox container on this host; a full URL points at a dedicated execution host. Applied on the next execution, so switching hosts — or switching back — needs no deploy and no restart. LEAVE IT SET: if it is blank the code runner falls back to a simulation that pattern-matches common problems instead of running anything, which is fine for a demo and wrong for grading.' },
  { key: 'CODE_EXEC_CONCURRENCY', label: 'Max concurrent executions (heavy)', group: 'execution', type: 'number', placeholder: '4',
    help: 'How many compiled-language programs (Java, C, C++) may run at once. Measured on the current 8-core host: one Java run takes ~7s and saturates a core because every run pays for a fresh javac, and six at once drove load to 7.6 with ALL SIX killed at ~32s. Raise this only after the sandbox has its own host, and only with load figures to back it.' },
  { key: 'JUDGE_SIGNING_SECRET', label: 'Interview Pilot judge — signing secret', group: 'execution', isSecret: true, type: 'password',
    help: 'Shared with Interview Pilot (System → Integrations → Code judge → Signing secret). At least 32 characters. Blank turns the judge off (it answers 503).' },
  { key: 'JUDGE_SIGNING_SECRET_PREVIOUS', label: 'Interview Pilot judge — previous secret', group: 'execution', isSecret: true, type: 'password',
    help: 'Only while rotating: the old secret, still accepted until Interview Pilot has the new one. Clear it afterwards.' },
  { key: 'JUDGE_EXEC_CONCURRENCY', label: 'Interview judge — concurrent compiled runs', group: 'execution', type: 'number', placeholder: '2',
    help: 'Slots for Java/C++/C#/Go/Rust/TypeScript runs from Interview Pilot, separate from the students\' slots. The sandbox sees both added together.' },
  { key: 'JUDGE_EXEC_CONCURRENCY_LIGHT', label: 'Interview judge — concurrent scripted runs', group: 'execution', type: 'number', placeholder: '6',
    help: 'Slots for Python/JavaScript/SQL runs from Interview Pilot, separate from the students\' slots.' },
  { key: 'CODE_EXEC_MAX_WAIT_MS', label: 'Max queue wait (ms)', group: 'execution', type: 'number', placeholder: '45000',
    help: 'How long a student waits for a free execution slot before being told the sandbox is busy. A queue is a slope; a rejection is a cliff — prefer waiting to failing.' },

  { key: 'OUTPERO_FEEDBACK_ENABLED', label: 'Outpero - feedback automation', group: 'integrations', type: 'text', help: 'Configure on Leads > Outpero AI calls.' },
  { key: 'OUTPERO_ASSIGNMENT_TIMING', label: 'Outpero - assignment timing', group: 'integrations', type: 'text' },
  { key: 'OUTPERO_STAGE_MAPPING', label: 'Outpero - outcome stage mapping', group: 'integrations', type: 'text' },
  { key: 'OUTPERO_MAX_CALL_ATTEMPTS', label: 'Outpero - maximum call attempts', group: 'integrations', type: 'number' },
  { key: 'OUTPERO_RETRY_GAP_MINUTES', label: 'Outpero - retry gap minutes', group: 'integrations', type: 'number' },
  { key: 'OUTPERO_MODE', label: 'Outpero — sending mode', group: 'integrations', type: 'text', placeholder: 'off',
    help: 'off, manual or auto. Set per institute on Leads → Outpero AI calls.' },
  { key: 'OUTPERO_ENDPOINT_URL', label: 'Outpero — lead intake endpoint', group: 'integrations', type: 'text',
    help: 'Outpero → AI employee → Instant leads → POST TO.' },
  { key: 'OUTPERO_LEAD_SECRET', label: 'Outpero — X-Outpero-Lead-Secret', group: 'integrations', isSecret: true, type: 'password' },
  { key: 'OUTPERO_SOURCES', label: 'Outpero — only these lead sources', group: 'integrations', type: 'text', help: 'Comma-separated; blank = every source. Automatic mode only.' },
  { key: 'OUTPERO_COURSES', label: 'Outpero — only these courses', group: 'integrations', type: 'text', help: 'Comma-separated; blank = every course. Automatic mode only.' },
  { key: 'OUTPERO_WEBHOOK_TOKEN', label: 'Outpero — call results webhook token', group: 'integrations', isSecret: true, type: 'password',
    help: 'Generated on Leads → Outpero AI Calls. Part of the webhook address Outpero posts call results to.' },
  { key: 'OUTPERO_PER_MINUTE', label: 'Outpero — leads per minute (bulk sends)', group: 'integrations', type: 'number', placeholder: '5',
    help: 'How fast a manual "send these leads" goes out, so Jyothi is not handed hundreds of calls at once.' },
  { key: 'CALLYZER_ENABLED', label: 'Callyzer — integration on/off', group: 'integrations', type: 'text', placeholder: 'off', help: 'Set per institute on Leads → Callyzer calls.' },
  { key: 'CALLYZER_ENV', label: 'Callyzer — sandbox or production', group: 'integrations', type: 'text', placeholder: 'sandbox' },
  { key: 'CALLYZER_API_KEY', label: 'Callyzer — API access key', group: 'integrations', isSecret: true, type: 'password', help: 'Callyzer → Connectors → API & Webhook → API Config.' },
  { key: 'CALLYZER_KEEP_RECORDINGS', label: 'Callyzer — keep a copy of recordings', group: 'integrations', type: 'text', placeholder: 'on' },
  { key: 'CALLYZER_WEBHOOK_TOKEN', label: 'Callyzer — webhook token', group: 'integrations', isSecret: true, type: 'password', help: 'Generated on Leads → Callyzer calls. Part of the webhook address.' },
  { key: 'CALLYZER_MEDIA_KEY', label: 'Callyzer — recording link signing key', group: 'integrations', isSecret: true, type: 'password', help: 'Generated automatically. Changing it breaks existing recording links.' },
  { key: 'CALLYZER_EMPLOYEE_MAP', label: 'Callyzer — phone → staff overrides', group: 'integrations', type: 'text' },
  { key: 'CALLYZER_SYNC_CURSOR', label: 'Callyzer — last sync (unix seconds)', group: 'integrations', type: 'text' },
  { key: 'CALLYZER_LAST_SYNC', label: 'Callyzer — last sync result', group: 'integrations', type: 'text' },
  { key: 'CALLYZER_LAST_DELIVERY', label: 'Callyzer — last webhook delivery', group: 'integrations', type: 'text' },
  { key: 'PLATFORM_OWNER_TENANT_ID', label: 'Platform owner institute id', group: 'integrations', type: 'text',
    help: 'The institute (CodeBegun) that may use the platform Razorpay, WhatsApp and Meta credentials. Every other institute must use its own. Blank = DEFAULT_TENANT_ID, then the "codebegun" slug. Takes effect on restart.' },
  { key: 'META_APP_SECRET', label: 'Meta App Secret', group: 'messaging', isSecret: true, type: 'password', help: 'Used to verify Meta Lead Ads webhook signatures.' },
  { key: 'WHATSAPP_APP_SECRET', label: 'WhatsApp App Secret', group: 'messaging', isSecret: true, type: 'password', help: 'App secret of the Meta app that sends WhatsApp webhooks. Leave blank if it is the same app as Lead Ads (META_APP_SECRET is used).' },
  { key: 'WHATSAPP_WEBHOOK_SIGNATURE', label: 'WhatsApp webhook signature check', group: 'messaging', type: 'text', placeholder: 'log',
    help: '"log" (default) checks Meta\'s signature and only logs a mismatch; "enforce" rejects unsigned or forged calls; "off" skips it. Switch to "enforce" once the server log shows no "signature mismatch" for real replies.' },
  { key: 'META_LEAD_WEBHOOK_SIGNATURE', label: 'Meta Lead Ads webhook signature check', group: 'messaging', type: 'text', placeholder: 'log',
    help: '"log" (default) checks Meta\'s signature on new-lead webhooks and only logs a mismatch; "enforce" rejects unsigned or forged calls; "off" skips it. Needs META_APP_SECRET. Switch to "enforce" once the server log shows no "signature" warnings for real leads.' },
  { key: 'META_LEAD_VERIFY_TOKEN', label: 'Meta Lead Webhook Verify Token', group: 'messaging', type: 'text' },
  { key: 'PAGE_ACCESS_TOKEN', label: 'Meta Page Access Token', group: 'messaging', isSecret: true, type: 'password' },

  // ── Other Integrations ───────────────────────────────────────────────────────
  { key: 'GOOGLE_ADS_WEBHOOK_KEY', label: 'Google Ads Webhook Key', group: 'integrations', isSecret: true, type: 'password', help: 'Shared secret for the Google Ads lead webhook.' },
  { key: 'UPI_ID', label: 'UPI ID (payments)', group: 'integrations', type: 'text', placeholder: 'name@bank', perTenant: true },
  // Razorpay — self-serve learning-plan unlock. Key ID is public (sent to the browser); the secret signs/verifies. Price is per-tenant so each institute can charge its own amount.
  { key: 'RAZORPAY_KEY_ID', label: 'Razorpay Key ID', group: 'integrations', type: 'text', placeholder: 'rzp_live_xxx / rzp_test_xxx', help: 'From Razorpay → Settings → API Keys. Used in the browser checkout — not a secret.', perTenant: true },
  { key: 'RAZORPAY_KEY_SECRET', label: 'Razorpay Key Secret', group: 'integrations', isSecret: true, type: 'password', placeholder: 'razorpay key secret', help: 'The secret paired with the Key ID above. Signs orders and verifies payments.', perTenant: true },
  { key: 'RAZORPAY_WEBHOOK_SECRET', label: 'Razorpay Webhook Secret', group: 'integrations', isSecret: true, type: 'password', help: 'Optional. Set the same value in Razorpay → Settings → Webhooks for the payment.captured webhook (server-side unlock fallback).', perTenant: true },
  { key: 'LEARNING_PLAN_PRICE_INR', label: 'Learning Plan Price (₹)', group: 'integrations', type: 'number', placeholder: '4999', help: 'Amount charged to unlock the full personalized plan. Leave blank to default to ₹4,999.', perTenant: true },
  { key: 'FEE_PAYMENT_MODE', label: 'Fee Payment Mode (online)', group: 'integrations', type: 'select', options: ['full', 'installments', 'partial'], help: 'How much a student can pay online per transaction: full = whole outstanding due; installments = one installment at a time; partial = any amount up to the due.', perTenant: true },
  { key: 'PASSPORT_ENABLED', label: 'CareerPilot — Platform Kill-switch', group: 'integrations', type: 'select', options: ['true', 'false'], help: 'Optional emergency OFF for the whole CareerPilot product. Leave blank/true; set to false only to force it off globally. The real on/off is the Enable toggle inside the CareerPilot → Config admin section.', perTenant: true },

  // ── Placement Outreach ───────────────────────────────────────────────────────
  { key: 'PARTNER_OUTREACH_DAILY_CAP', label: 'Daily Send Cap', group: 'placement', type: 'number', placeholder: '25', help: 'Max cold/follow-up outreach emails sent per day (per tenant). Protects sender reputation.', perTenant: true },
  { key: 'PARTNER_OUTREACH_MIN_GAP_MINUTES', label: 'Minutes Between Sends', group: 'placement', type: 'number', placeholder: '20', help: 'Minimum gap between two outreach sends so they look human and spread out.', perTenant: true },
  { key: 'PARTNER_FOLLOWUP_MAX', label: 'Max Follow-ups', group: 'placement', type: 'number', placeholder: '3', help: 'How many follow-ups to send if there is no reply, before the sequence stops.', perTenant: true },
  { key: 'PARTNER_FOLLOWUP_GAP_DAYS', label: 'Days Between Follow-ups', group: 'placement', type: 'number', placeholder: '3', help: 'Spacing between follow-up emails.', perTenant: true },
  { key: 'PLACEMENT_SENDER_NAME', label: 'Outreach Sender Name', group: 'placement', type: 'text', placeholder: 'Siva — CodeBegun Placements', help: 'Signature name used in outreach emails. Falls back to the Email From name.', perTenant: true },
  { key: 'TODOIST_API_TOKEN', label: 'Todoist API Token', group: 'placement', isSecret: true, type: 'password', help: 'Personal Todoist API token — used to create hot-lead and quarterly check-in tasks (later steps).', perTenant: true },
  { key: 'PLACEMENT_GUARANTEE_DAYS', label: 'Placement Guarantee (days)', group: 'placement', type: 'number', placeholder: '90', help: 'Guarantee window after a placement; you are alerted before it expires.', perTenant: true },
  { key: 'PLACEMENT_CHECKIN_DAYS', label: 'Retention Check-in (days)', group: 'placement', type: 'number', placeholder: '90', help: 'How often to remind you to check in with an active partner.', perTenant: true },
  { key: 'PLACEMENT_FEE_PERCENT', label: 'Placement Fee (% of CTC)', group: 'placement', type: 'number', placeholder: '8.33', help: 'Used to estimate revenue in analytics (e.g. 8.33 ≈ one month salary).', perTenant: true },
  { key: 'PARTNER_EMAIL_LOGO_URL', label: 'Outreach Email Logo URL', group: 'placement', type: 'text', placeholder: 'https://…/logo.png', help: 'Logo shown at the top of branded outreach emails (vouch / candidate-profile / replies). Cold emails stay logo-free for deliverability.', perTenant: true },
  { key: 'PARTNER_MAILING_ADDRESS', label: 'Sender Mailing Address (footer)', group: 'placement', type: 'text', placeholder: 'CodeBegun, <street>, Hyderabad 500001', help: 'Physical address shown in the email footer — required by anti-spam rules for cold outreach.', perTenant: true },
  { key: 'PARTNER_IMAP_ENABLED', label: 'Auto-detect Replies (IMAP)', group: 'placement', type: 'select', options: ['false', 'true'], placeholder: 'false', help: 'When on, the outreach mailbox is polled and a partner’s sequence auto-stops the moment they reply (no need to click “Mark replied”). Uses the same mailbox as your Email settings.', perTenant: true },
  { key: 'IMAP_HOST', label: 'IMAP Host', group: 'placement', type: 'text', placeholder: 'imap.gmail.com', help: 'IMAP server of the outreach mailbox. Leave blank for Gmail (defaults to imap.gmail.com).', perTenant: true },
  { key: 'IMAP_PORT', label: 'IMAP Port', group: 'placement', type: 'number', placeholder: '993', help: 'Usually 993 (implicit TLS).', perTenant: true },
  { key: 'APOLLO_API_KEY', label: 'Apollo.io API Key (contact enrichment)', group: 'placement', isSecret: true, type: 'password', placeholder: 'apollo api key', help: 'Apollo.io → Settings → Integrations → API. Powers "Add by Company" — enter a company and auto-find HR / decision-maker / CEO contacts to send outreach to. Leave blank to add contacts manually.', perTenant: true },
  { key: 'PLACEMENT_AI_COPY', label: 'AI-write outreach emails', group: 'placement', type: 'select', options: ['true', 'false'], placeholder: 'true', help: 'When on, intro & follow-up emails are personalised per company by AI (Claude/OpenAI), falling back to the fixed template if AI is unavailable. Set false to always use the hand-written template.', perTenant: true },

  // ── AI Interview ─────────────────────────────────────────────────────────────
  { key: 'INTERVIEW_VOICE_PROVIDER', label: 'Interviewer Voice', group: 'interview', type: 'select', options: ['browser', 'elevenlabs'], placeholder: 'browser', help: 'browser = free robotic voice; elevenlabs = natural human voice (needs key below).', perTenant: true },
  { key: 'ELEVENLABS_API_KEY', label: 'ElevenLabs API Key', group: 'interview', isSecret: true, type: 'password', placeholder: 'sk_...', help: 'ElevenLabs → Profile → API key. Powers the natural interviewer voice.', perTenant: true },
  { key: 'ELEVENLABS_VOICE_ID', label: 'ElevenLabs Voice ID', group: 'interview', type: 'text', placeholder: 'EXAVITQu4vr4xnSDxMaL', help: 'ElevenLabs → Voices → copy a voice ID (e.g. a warm professional voice).', perTenant: true },
  { key: 'INTERVIEW_AVATAR_PROVIDER', label: 'Interviewer Face', group: 'interview', type: 'select', options: ['animated', 'did'], placeholder: 'animated', help: 'animated = free avatar tile that animates while speaking; did = D-ID real-time talking head (needs key below).', perTenant: true },
  { key: 'DID_API_KEY', label: 'D-ID API Key', group: 'interview', isSecret: true, type: 'password', placeholder: 'basic ...', help: 'D-ID → Studio → API. Powers the real-time talking-head interviewer.', perTenant: true },
  { key: 'INTERVIEW_AVATAR_IMAGE_URL', label: 'Interviewer Avatar Image URL', group: 'interview', type: 'text', placeholder: 'https://.../interviewer.jpg', help: 'A professional headshot used as the talking-head presenter (and the avatar tile).', perTenant: true },
  { key: 'INTERVIEW_INTERVIEWER_NAME', label: 'Interviewer Name', group: 'interview', type: 'text', placeholder: 'Maya', help: 'The persona name the AI introduces itself as.', perTenant: true },

  // ── Live Classes (100ms) ─────────────────────────────────────────────────────
  { key: 'HMS_APP_ACCESS_KEY', label: '100ms App Access Key', group: 'live-classes', isSecret: true, type: 'password', placeholder: 'app access key', help: '100ms Dashboard → Developer → App Credentials → App Access Key.' },
  { key: 'HMS_APP_SECRET', label: '100ms App Secret', group: 'live-classes', isSecret: true, type: 'password', placeholder: 'app secret', help: '100ms Dashboard → Developer → App Credentials → App Secret. Signs room/join tokens — kept server-side only.' },
  { key: 'HMS_TEMPLATE_ID', label: '100ms Template ID', group: 'live-classes', type: 'text', placeholder: '6a5114e5...', help: '100ms Dashboard → Templates → your Webinar template → Template ID. Defines the roles (broadcaster / viewer / viewer-on-stage).' },
  { key: 'HMS_SUBDOMAIN', label: '100ms Subdomain', group: 'live-classes', type: 'text', placeholder: 'code-webinar-2111.app.100ms.live', help: 'Your 100ms app subdomain (from the dashboard).' },
  { key: 'HMS_WEBHOOK_SECRET', label: '100ms Webhook Secret', group: 'live-classes', isSecret: true, type: 'password', help: 'Optional. Shared secret to verify 100ms webhook calls (recording ready, peer join/leave). Set the same value in Dashboard → Developer → Webhooks.' },
  { key: 'HMS_WEBHOOK_ENFORCE', label: '100ms Webhook — refuse calls without the secret', group: 'live-classes', type: 'text', placeholder: 'false', help: 'Leave "false" until you have added the secret in 100ms (Dashboard → Developer → Webhooks → headers, any header name, e.g. x-webhook-secret). Until then a call without it is accepted and logged. Set "true" once the server log shows no "secret missing" warnings: fake recordings and attendance are then refused.' },

  // ── AI Communication Lab ─────────────────────────────────────────────────────
  { key: 'COMMUNICATION_LAB_LEADERBOARD', label: 'Show Leaderboard', group: 'communication-lab', type: 'select', options: ['true', 'false'], placeholder: 'true', help: 'Batch leaderboard visibility for students.', perTenant: true },
  { key: 'COMMUNICATION_LAB_ACHIEVEMENTS', label: 'Enable Achievements', group: 'communication-lab', type: 'select', options: ['true', 'false'], placeholder: 'true', help: 'Award achievement badges for streaks and scores.', perTenant: true },
  { key: 'COMMUNICATION_LAB_STREAK_LEAVE_PROTECT', label: 'Leave Protects Streak', group: 'communication-lab', type: 'select', options: ['false', 'true'], placeholder: 'false', help: 'When on, an approved-leave day does not reset a student’s streak.', perTenant: true },
  { key: 'COMMUNICATION_LAB_RETENTION_DAYS', label: 'Recording Retention (days)', group: 'communication-lab', type: 'number', placeholder: '180', help: 'How long practice recordings are kept before cleanup. Blank = keep indefinitely.', perTenant: true },
];

export const SECRET_KEYS = new Set(SETTING_DEFS.filter(d => d.isSecret).map(d => d.key));
export const getDef = (key: string) => SETTING_DEFS.find(d => d.key === key);
export const MANAGED_KEYS = SETTING_DEFS.map(d => d.key);
export const PER_TENANT_KEYS = new Set(SETTING_DEFS.filter(d => d.perTenant).map(d => d.key));
