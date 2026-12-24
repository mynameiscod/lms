import express from 'express';
import { tenantForToken, receiveCall } from '../services/outperoCallService';
import { runWithTenant } from '../services/requestContext';
import { tenantForHost } from '../services/tenantDomainService';
import { getBranding } from '../services/tenantBrandingService';
import { publicBranding } from '../services/tenantBrandingService';
import { servePdf } from '../services/whatsAppFileService';
import authRoutes from './authRoutes';
import tenantRoutes from './tenantRoutes';
import courseRoutes from './courseRoutes';
import subjectRoutes from './subjectRoutes';
import chapterRoutes from './chapterRoutes';
import enrollmentRoutes from './enrollmentRoutes';
import userRoutes from './userRoutes';
import roleRoutes from './roleRoutes';
import batchRoutes from './batchRoutes';
import attendanceRoutes from './attendanceRoutes';
import studentRulesRoutes from './studentRulesRoutes';
import agreementRoutes from './agreementRoutes';
import quizRoutes from './quizRoutes';
import questionRoutes from './questionRoutes';
import contentRoutes from './contentRoutes';
import progressRoutes from './progressRoutes';
import studentProfileRoutes from './studentProfileRoutes';
import oauthRoutes from './oauthRoutes';
import assignmentRoutes from './assignmentRoutes';
import dashboardRoutes from './dashboardRoutes';
import studentReportRoutes from './studentReportRoutes';
import examRoutes from './examRoutes';
import labTrackRoutes from './labTrackRoutes';
import weeklyReportRoutes from './weeklyReportRoutes';
import websiteBatchRoutes from './websiteBatchRoutes';
import websiteContentRoutes from './websiteContentRoutes';
import websiteRequestRoutes from './websiteRequestRoutes';
import activityRoutes from './activityRoutes';
import interviewQuestionRoutes from './interviewQuestionRoutes';
import topicRoutes from './topicRoutes';
import subTopicRoutes from './subTopicRoutes';
import leadRoutes from './leadRoutes';
import leadStageRoutes from './leadStageRoutes';
import leadPipelineRoutes from './leadPipelineRoutes';
import leadSavedViewRoutes from './leadSavedViewRoutes';
import leadReportRoutes from './leadReportRoutes';
import leadAlertRoutes from './leadAlertRoutes';
import topicLibraryRoutes from './topicLibraryRoutes';
import leadAutomationRoutes from './leadAutomationRoutes';
import workflowRoutes from './workflowRoutes';
import leadMentionRoutes from './leadMentionRoutes';
import leadFormConfigRoutes from './leadFormConfigRoutes';
import codeSnippetRoutes from './codeSnippetRoutes';
import shareRoutes from './shareRoutes';
import leadStageHistoryRoutes from './leadStageHistoryRoutes';
import whatsappRoutes from './whatsappRoutes';
import followUpRoutes from './followUpRoutes';
import seatReservationRoutes from './seatReservationRoutes';
import leadPriorityRoutes from './leadPriorityRoutes';
import qualificationRoutes from './qualificationRoutes';
import salesContentRoutes from './salesContentRoutes';
import leadAIRoutes from './leadAIRoutes';
import lostReasonRoutes from './lostReasonRoutes';
import publicLeadRoutes from './publicLeadRoutes';
import battleRoutes from './battleRoutes';
import hackathonRoutes from './hackathonRoutes';
import publicBattleRoutes from './publicBattleRoutes';
import publicHackathonRoutes from './publicHackathonRoutes';
import publicHackathonExamRoutes from './publicHackathonExamRoutes';
import hackathonExamRoutes from './hackathonExamRoutes';
import metaLeadAdsRoutes from './metaLeadAdsRoutes';
import metaCrmRoutes from './metaCrmRoutes';
import googleSheetRoutes from './googleSheetRoutes';
import googleSheetsRoutes from './googleSheetsRoutes';
import sheetSyncRoutes from './sheetSyncRoutes';
import leadScoringRoutes from './leadScoringRoutes';
import leadSourceConfigRoutes from './leadSourceConfigRoutes';
import leadDispositionRoutes from './leadDispositionRoutes';
import interviewTemplateRoutes from './interviewTemplateRoutes';
import departmentRoutes from '../college/departmentRoutes';
import membershipRoutes from '../college/membershipRoutes';
import curriculumRoutes from '../college/curriculumRoutes';
import crtRoutes from '../crt/crtRoutes';
import placementDriveRoutes from '../placement/placementDriveRoutes';
import alumniRoutes from '../alumni/alumniRoutes';
import notificationRoutes from '../notifications/notificationRoutes';
import meetingRoutes from './meetingRoutes';
import leadAssignmentRoutes from './leadAssignmentRoutes';
import whatsappDripConfigRoutes from './whatsappDripConfigRoutes';
import salesCallRecordingRoutes from './salesCallRecordingRoutes';
import salesPlaybookRoutes from './salesPlaybookRoutes';
import leadResourceRoutes from './leadResourceRoutes';
import { playRecording } from '../controllers/salesCallRecordingController';
import googleAdsRoutes from './googleAdsRoutes';
import aiCallRoutes from './aiCallRoutes';
import adminPublicQuizRoutes from './adminPublicQuizRoutes';
import learningContentLibraryRoutes from './learningContentLibraryRoutes';
import liveSessionRoutes from './liveSessionRoutes';
import learningCurriculumRoutes from './curriculumRoutes';
import adaptiveCurriculumRoutes from './adaptiveCurriculumRoutes';
import enrollmentPlanRoutes from './enrollmentPlanRoutes';
import projectRoutes from './projectRoutes';
import jobApplicationRoutes from './jobApplicationRoutes';
import mentorRoutes from './mentorRoutes';
import resourceRoutes from './resourceRoutes';
import speakingRoutes from './speakingRoutes';
import drillRoutes from './drillRoutes';
import liveClassRoutes from './liveClassRoutes';
import { rateLimit } from '../middleware/rateLimit';
import { hmsWebhook, publicInviteInfo, publicJoin } from '../controllers/liveClassController';
import communicationRoutes from './communicationRoutes';
import thinkingLabRoutes from './thinkingLabRoutes';
import visualizerRoutes from './visualizerRoutes';
import batchOfferingRoutes from './batchOfferingRoutes';
import assessmentScheduleRoutes from './assessmentScheduleRoutes';
import passportRoutes from './passportRoutes';
import { careerPilotActivity, careerPilotMemberActivity } from '../middleware/careerPilotActivity';
import publicPassportRoutes from './publicPassportRoutes';
import lmsDemoRoutes, { publicLmsDemoRoutes } from './lmsDemoRoutes';
import referralRoutes, { publicReferralRoutes } from './referralRoutes';
import salesTeamRoutes from './salesTeamRoutes';
import demoBookingRoutes, { publicDemoRoutes } from './demoBookingRoutes';
import websiteAnalyticsRoutes from './websiteAnalyticsRoutes';
import conceptLessonRoutes from './conceptLessonRoutes';
import interactiveLessonRoutes from './interactiveLessonRoutes';
import adminLogsRoute from './adminLogsRoute';
import scheduledInterviewRoutes from './scheduledInterviewRoutes';
import recordingLogRoutes from './recordingLogRoutes';
import leaveRequestRoutes from './leaveRequestRoutes';
import playgroundRoutes from './playgroundRoutes';
import resumeRoutes from './resumeRoutes';
import careerProfileRoutes from './careerProfileRoutes';
import placementPartnerRoutes from './placementPartnerRoutes';
import placementDeskRoutes from './placementDeskRoutes';
import talentPoolRoutes from './talentPoolRoutes';
import talentPortalRoutes from './talentPortalRoutes';
import feeRoutes from './feeRoutes';
import publicAssessmentRoutes from './publicAssessmentRoutes';
import publicCertificateRoutes from './publicCertificateRoutes';
import publicProofRoutes from './publicProofRoutes';
import placementProgramRoutes, { publicPlacementProgramRoutes } from './placementProgramRoutes';
import candidateProofRoutes from './candidateProofRoutes';
import certificateRoutes from './certificateRoutes';
import aiUsageRoutes from './aiUsageRoutes';
import assessmentItemRoutes from './assessmentItemRoutes';
import assessmentCandidatesRoutes from './assessmentCandidatesRoutes';
import systemSettingsRoutes from './systemSettingsRoutes';
import whatsAppTemplateRoutes from './whatsAppTemplateRoutes';
import whatsAppChatRoutes from './whatsAppChatRoutes';
import problemBankRoutes from './problemBankRoutes';
import questionPoolRoutes from './questionPoolRoutes';
import poolExamRoutes from './poolExamRoutes';
import poolExamResultRoutes from './poolExamResultRoutes';
import codingPracticeRoutes from './codingPracticeRoutes';
import externalApiRoutes from './externalApiRoutes';
import codeJudgeRoutes from './codeJudgeRoutes';
import { moduleGate } from '../middleware/moduleGate';
import outperoRoutes from './outperoRoutes';
import callyzerRoutes from './callyzerRoutes';
import * as callyzer from '../services/callyzerService';
import { sendFileWithRanges } from '../services/bunnyStorageService';
import leadArchiveRoutes from './leadArchiveRoutes';
import eventApiRoutes, { publicEventRoutes } from './eventApiRoutes';
import collegeDataRoutes, { publicCollegeDataRoutes } from './collegeDataRoutes';
import tenantIntegrationsRoutes from './tenantIntegrationsRoutes';
import practicePassRoutes from './practicePassRoutes';
import projectStudioRoutes from './projectStudioRoutes';
import employeeRoutes from './employeeRoutes';
import employeePortalRoutes from './employeePortalRoutes';
import employeeActivityRoutes from './employeeActivityRoutes';
import employeeExpenseRoutes from './employeeExpenseRoutes';
import incentiveRoutes from './incentiveRoutes';
import hrLetterRoutes, { publicLetterRoutes } from './hrLetterRoutes';
import companyExpenseRoutes from './companyExpenseRoutes';
import interviewHubRoutes from './interviewHubRoutes';
import questionBookRoutes from './questionBookRoutes';
import contentLibraryRoutes from './contentLibraryRoutes';
import concernRoutes from './concernRoutes';
import supportRoutes from './supportRoutes';
import monitorRoutes from './monitorRoutes';
import paymentRoutes from './paymentRoutes';
import { webhook as paymentWebhook, paymentReturn } from '../controllers/paymentController';
import { partnerUnsubscribe } from '../controllers/partnerPublicController';
// Boot notification listeners
import '../notifications/notificationService';
import { unsubscribe } from '../controllers/unsubscribeController';
import { sesEvents } from '../controllers/sesEventsController';

const router = express.Router();

// Module switches set by the SaaS admin are enforced here, ahead of every router (middleware/moduleGate).
router.use(moduleGate);

// PUBLIC ROUTES (no auth required)
// CareerPilot signup (specific, before generic /public). Mounted at BOTH paths:
// /passport is the legacy path and must keep answering, because member card links
// already sent to recruiters point at it and cannot be recalled.
// A web assignment's images: the student's page in the preview loads them with no sign-in.
router.get('/public/assignment-assets/:tenantId/:file', async (req, res) => {
  const m = /^([a-f0-9]{24})\.webp$/i.exec(String(req.params.file || ''));
  if (!m) return res.status(404).end();
  try {
    const { openAsset } = await import('../services/webAssignment/assetService');
    const f = await openAsset(String(req.params.tenantId), m[1]);
    if (!f) return res.status(404).end();
    res.setHeader('Content-Type', f.contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    f.stream.on('error', () => { if (!res.headersSent) res.status(404); res.end(); });
    f.stream.pipe(res);
  } catch { res.status(404).end(); }
});
router.use('/public/lms-demo', publicLmsDemoRoutes); // the free LMS demo sign-up (no auth)
router.use('/public/refer', publicReferralRoutes); // LMS Refer & Earn: the link a student shares (no auth)
router.use('/public/careerpilot', careerPilotActivity, publicPassportRoutes);
router.use('/public/passport', careerPilotActivity, publicPassportRoutes);
// Problem Bank external API — API-key auth (not a user session); for colleges, partners and Interview Pilot.
router.use('/external', externalApiRoutes);
// CodeBegun Judge for Interview Pilot — HMAC-signed, no session (Judge URL = https://<platform>/api/v1/judge).
router.use('/judge', codeJudgeRoutes);
// Public: Outpero's post-call webhook. The token in the path is the institute's secret (Leads →
// Outpero AI Calls); an unknown token gets 404 and nothing is stored.
router.post('/public/outpero/calls/:token', async (req, res) => {
  const tenantId = tenantForToken(String(req.params.token || ''));
  if (!tenantId) return res.status(404).json({ success: false, message: 'Unknown webhook' });
  try {
    const r = await runWithTenant(tenantId, () => receiveCall(tenantId, req.body));
    res.json({ success: true, data: r });
  } catch (e: any) {
    console.error('[outpero-calls] delivery failed', e?.message);
    res.status(500).json({ success: false, message: 'Could not store the call' });
  }
});
// Public: Callyzer's webhook (call logs from counsellors' phones). The token in the path is the
// institute's secret (Leads → Callyzer calls); an unknown token gets 404 and nothing is stored.
router.post('/public/callyzer/webhook/:token', async (req, res) => {
  const tenantId = callyzer.tenantForToken(String(req.params.token || ''));
  if (!tenantId) return res.status(404).json({ success: false, message: 'Unknown webhook' });
  try {
    const r = await runWithTenant(tenantId, () => callyzer.receiveWebhook(tenantId, req.body, req.headers as any));
    res.json({ success: true, data: r });
  } catch (e: any) {
    console.error('[callyzer-webhook] delivery failed', e?.message);
    res.status(500).json({ success: false, message: 'Could not store the calls' });
  }
});
// Public: a call recording, played from the lead page. The signature in the link is the permission
// (only the server can make it, and only people who can open the lead are given the link).
router.get('/public/callyzer/recordings/:id/:sig', async (req, res) => {
  try {
    const call: any = await callyzer.callForRecordingLink(String(req.params.id), String(req.params.sig));
    if (!call) return res.status(404).json({ success: false, message: 'Recording not found' });
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (call.recordingKey) return await sendFileWithRanges(req as any, res, call.recordingKey, 'audio/mpeg');
    if (call.recordingUrl) return res.redirect(302, call.recordingUrl);
    res.status(404).json({ success: false, message: 'The recording has not arrived yet' });
  } catch (e: any) {
    console.error('[callyzer-recording] play failed', e?.message);
    if (!res.headersSent) res.status(502).json({ success: false, message: 'Could not load the recording' });
  }
});
// Public: an uploaded sales call recording, played on the lead page. The signed, expiring link is the
// permission — only people who can open the lead's recordings list are given it.
router.get('/public/sales-call-recordings/:id/audio', playRecording as any);
// The same, with the file type in the path (audio.wav, audio.m4a…) for tools that go by the extension.
router.get('/public/sales-call-recordings/:id/audio.:ext([a-z0-9]{2,5})', playRecording as any);
// Public: which institute owns the domain this page was opened on (custom domains).
// PDFs for WhatsApp template headers — Meta downloads them from here at every send (public by design).
router.get('/public/wa-files/:tenantId/:name', servePdf);
router.get('/public/branding-by-host', async (req, res) => {
  try {
    const id = await tenantForHost(String(req.headers['x-forwarded-host'] || req.headers.host || ''));
    const b = id ? await publicBranding(id) : null;
    res.json({ success: true, data: b ? { ...b, slug: (await getBranding(id!)).slug } : null });
  } catch { res.json({ success: true, data: null }); }
});
// Public: the login page shows an institute's name/logo before sign-in (no private data).
router.get('/public/branding/:idOrSlug', async (req, res) => {
  try {
    const b = await publicBranding(String(req.params.idOrSlug));
    if (!b) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, data: b });
  } catch { res.status(404).json({ success: false, message: 'Not found' }); }
});
router.use('/event-apis', eventApiRoutes); // Event APIs: admin-defined registration APIs for the website
router.use('/lead-archive', leadArchiveRoutes); // Leads → Archive (admins): archive by filter, restore, delete after 3 years
router.use('/callyzer', callyzerRoutes); // leads → Callyzer (counsellors' own SIM calls + recordings)
router.use('/outpero', outperoRoutes); // leads → Outpero AI calls (off / manual / auto)
router.use('/tenant-integrations', tenantIntegrationsRoutes); // institute admin: own Razorpay, UPI, email, Meta pixel
router.use('/public/assessment', publicAssessmentRoutes); // specific first
router.use('/public/certificate', publicCertificateRoutes); // certificate verification (specific, before generic /public)
router.get('/public/partner-unsubscribe/:token', partnerUnsubscribe); // one-click opt-out (public, signed token) — before the generic /public mount
router.use('/public/proof', publicProofRoutes); // HR-facing candidate proof profile (specific, before generic /public)
router.use('/public/college-data', publicCollegeDataRoutes); // College Data intake API (X-Api-Key)
router.use('/public/events', publicEventRoutes); // Event APIs: what the website calls (live events, fields, registrations)
router.use('/public/letters', publicLetterRoutes); // HR letters: the person opens their letter, accepts or declines (no auth)
router.use('/public/placement-program', publicPlacementProgramRoutes); // ad landing form (specific, before generic /public)
router.get('/public/unsubscribe', unsubscribe);
// Amazon SES bounce/complaint events via SNS (public, signature-verified).
// express.json() only parses application/json; SNS posts text/plain, so this
// route gets its own permissive parser before the generic /public mount.
router.post('/public/ses-events', express.json({ type: '*/*', limit: '1mb', verify: (req, _res, buf) => { (req as any).rawBody = buf; } }), sesEvents);
// Public hackathon funnel — no auth, called from the marketing site. Specific paths, so
// mounted before the generic /public router.
router.use('/public', publicHackathonExamRoutes);
router.use('/public', publicHackathonRoutes);
router.use('/public', publicBattleRoutes); // Tech Battle public funnel (specific battle paths, before generic /public)
router.use('/public/demo', publicDemoRoutes); // CRM: Book a demo — booking page + personal booking links (no auth)
router.use('/public', publicLeadRoutes);
router.use('/battles', battleRoutes);
router.use('/placement-program', placementProgramRoutes);
router.use('/hackathons', hackathonRoutes);
router.use('/certificates', certificateRoutes);
router.use('/ai-usage', aiUsageRoutes);
router.use('/meta-leads', metaLeadAdsRoutes);
router.use('/meta-crm', metaCrmRoutes);
router.post('/payments/webhook', paymentWebhook); // Razorpay webhook (public, signature-verified) — before the authed /payments mount
router.all('/payments/return', paymentReturn);    // Razorpay redirect-mode return URL (public) — settles + bounces to app
router.post('/hms/webhook', hmsWebhook); // 100ms webhook (public) — recording ready, peer join/leave
// Public: a live-class invitee's personal join link (/live/<token>) — no login.
router.get('/public/live/:token', rateLimit('liveJoin'), publicInviteInfo as any);
router.post('/public/live/:token/join', rateLimit('liveJoin'), publicJoin as any);

router.use('/auth', authRoutes);
router.use('/tenants', tenantRoutes);
router.use('/courses', courseRoutes);
router.use('/subjects', subjectRoutes);
router.use('/chapters', chapterRoutes);
router.use('/enrollments', enrollmentRoutes);
router.use('/users', userRoutes);
router.use('/roles', roleRoutes);
router.use('/batches', batchRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/student-rules', studentRulesRoutes); // office QR attendance, inactivity alerts, profile gate
router.use('/agreements', agreementRoutes); // terms & agreements students accept (and sign)
router.use('/quizzes', careerPilotMemberActivity, quizRoutes);
router.use('/assessment-items', assessmentItemRoutes);
router.use('/hackathon-exams', hackathonExamRoutes);
router.use('/assessment-candidates', assessmentCandidatesRoutes);
router.use('/concerns', concernRoutes);
router.use('/support', supportRoutes);  // Help & Support (CareerPilot)
router.use('/monitor', monitorRoutes);  // browser error reports for the support monitor
router.use('/questions', questionRoutes);
router.use('/content', contentRoutes);
router.use('/progress', progressRoutes);
router.use('/student-profile', studentProfileRoutes);
router.use('/oauth', oauthRoutes);
router.use('/assignments', careerPilotMemberActivity, assignmentRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/student-reports', studentReportRoutes);
router.use('/exams', examRoutes);
router.use('/lab-tracks', labTrackRoutes);
router.use('/weekly-reports', weeklyReportRoutes);
router.use('/website-batches', websiteBatchRoutes); // next batch date + seats shown on the public website
router.use('/website-requests', websiteRequestRoutes); // "Join our team" + "Hire from us" from the website (kept apart from leads)
router.use('/website-content', websiteContentRoutes); // placements (numbers, companies, students) shown on the public website
router.use('/activity', activityRoutes);
router.use('/candidate-proof', candidateProofRoutes);
router.use('/interview-questions', interviewQuestionRoutes);
router.use('/topics', topicRoutes);
router.use('/sub-topics', subTopicRoutes);
router.use('/leads', leadRoutes);
router.use('/lead-stages', leadStageRoutes);
router.use('/lead-pipeline', leadPipelineRoutes);
router.use('/lead-views', leadSavedViewRoutes);
router.use('/lead-reports', leadReportRoutes);
router.use('/lead-automation', leadAutomationRoutes);
router.use('/lead-mentions', leadMentionRoutes); // Tags on leads (@teammate)
router.use('/workflows', workflowRoutes); // Workflow Builder: WhatsApp/lead automations
router.use('/lead-dispositions', leadDispositionRoutes);
router.use('/lead-form-config', leadFormConfigRoutes);
router.use('/code-snippets', codeSnippetRoutes);
router.use('/share', shareRoutes);
router.use('/stage-history', leadStageHistoryRoutes);
router.use('/whatsapp', whatsappRoutes);
router.use('/whatsapp-chat', whatsAppChatRoutes); // read & answer a person's WhatsApp conversation
router.use('/follow-ups', followUpRoutes);
router.use('/seat-reservations', seatReservationRoutes);
router.use('/lead-priority', leadPriorityRoutes);
router.use('/qualification', qualificationRoutes);
router.use('/sales-content', salesContentRoutes);
router.use('/lead-ai', leadAIRoutes);
router.use('/lost-reasons', lostReasonRoutes);
router.use('/google-sheet-integrations', googleSheetRoutes);
// Google Sheets Sync: students' chosen details to a Google Sheet (2026-12-09)
router.use('/google-sheets', googleSheetsRoutes);
router.use('/sheet-syncs', sheetSyncRoutes);
router.use('/lead-scoring', leadScoringRoutes);
router.use('/lead-source-config', leadSourceConfigRoutes);
router.use('/interview-module', interviewTemplateRoutes);

// ─── College Module ────────────────────────────────────────────────────────────
router.use('/college/departments', departmentRoutes);
router.use('/college/membership', membershipRoutes);
router.use('/college/curriculum', curriculumRoutes);
router.use('/college/crt', crtRoutes);
router.use('/college/placement', placementDriveRoutes);
router.use('/college/alumni', alumniRoutes);
router.use('/notifications', notificationRoutes);
router.use('/meetings', meetingRoutes);
router.use('/lead-assignment', leadAssignmentRoutes); // the one lead assignment setting
router.use('/topic-library', topicLibraryRoutes); // predefined quiz + assignment for every topic
router.use('/lead-alerts', leadAlertRoutes); // who hears about a new lead, how, and the escalations
router.use('/whatsapp-drip-config', whatsappDripConfigRoutes);
router.use('/whatsapp-templates', whatsAppTemplateRoutes); // author Meta templates in the LMS + assign to system uses
router.use('/problem-bank', problemBankRoutes); // single store of runnable coding problems
router.use('/question-pools', questionPoolRoutes); // reusable shortlists of bank questions that pool exams draw from
router.use('/pool-exams', poolExamRoutes); // students sitting exams drawn from question pools
router.use('/pool-exam-results', poolExamResultRoutes); // teachers: results, papers, question statistics, release, export
router.use('/coding-practice', careerPilotMemberActivity, codingPracticeRoutes); // learners solving problem sets from the bank
router.use('/employees', employeeRoutes); // employee directory, profiles, pay history, logins, lists
router.use('/employee-portal', employeePortalRoutes); // an employee's own profile, daily activity, expenses
router.use('/employee-activity', employeeActivityRoutes); // daily activity review
router.use('/hr-letters', hrLetterRoutes); // HR letters: offer letters prepared, approved, sent and signed
router.use('/employee-expenses', employeeExpenseRoutes); // employee claims: approval, payment
router.use('/college-data', collegeDataRoutes); // College Data: colleges, student contacts, imports, WhatsApp sends
router.use('/incentives', incentiveRoutes); // sales incentive programs: plans, teams, people, admissions, approvals
router.use('/company-expenses', companyExpenseRoutes); // the company expense ledger: bills, recurring, salaries, reports
router.use('/practice-pass', practicePassRoutes); // daily practice attendance + placement hold
router.use('/project-studio', projectStudioRoutes); // guided end-to-end projects: sprints → days → tasks
router.use('/interview-hub', interviewHubRoutes); // real interview experiences, global pool + invites
router.use('/question-books', questionBookRoutes); // staff-written interview question books, read notebook-style
router.use('/content-library', contentLibraryRoutes); // Problem Bundles: one library of every assessable item (additive)
router.use('/sales-call-recordings', salesCallRecordingRoutes);
router.use('/sales-playbook', salesPlaybookRoutes); // what the call coach judges calls against
router.use('/lead-resources', leadResourceRoutes); // one-click Send on a lead: brochures, PDFs, links
router.use('/google-leads', googleAdsRoutes);
router.use('/ai-calls', aiCallRoutes);
router.use('/public-quizzes', adminPublicQuizRoutes);

// ─── Learning Plan Module ──────────────────────────────────────────────────────
router.use('/learning-library', careerPilotMemberActivity, learningContentLibraryRoutes);
router.use('/live-classes', liveSessionRoutes);
router.use('/hms-classes', liveClassRoutes); // 100ms-backed hybrid live classes (webinar stage model)
router.use('/curricula', learningCurriculumRoutes);
// Adaptive plans. Mounted alongside rather than inside /curricula: the resource is a
// STUDENT'S plan, not a curriculum, and nesting it would imply curriculum permissions apply.
router.use('/adaptive', adaptiveCurriculumRoutes);
router.use('/enrollment-plans', careerPilotMemberActivity, enrollmentPlanRoutes);
router.use('/lms-demo', lmsDemoRoutes); // LMS demo students + the LMS Demo admin screen
router.use('/referrals', referralRoutes); // LMS Refer & Earn: student page + admin Referrals screen
router.use('/website-analytics', websiteAnalyticsRoutes); // Website visitor tracking: dashboard + popular clicks
router.use('/demo-slots', demoBookingRoutes); // CRM: Book a demo — slots, attendees, settings
router.use('/sales-teams', salesTeamRoutes); // Leads add-on: sales teams, daily member reports, manager review
router.use('/projects', projectRoutes);
router.use('/job-applications', jobApplicationRoutes);
router.use('/ai-mentor', mentorRoutes);
router.use('/resources', resourceRoutes);
router.use('/speaking', speakingRoutes);
router.use('/communication', communicationRoutes); // AI Communication Lab
router.use('/drills', drillRoutes);
router.use('/thinking-lab', thinkingLabRoutes);
router.use('/visualizer', visualizerRoutes); // Code Visualizer
router.use('/payments', paymentRoutes);
router.use('/batch-offerings', batchOfferingRoutes);
router.use('/assessment-schedules', assessmentScheduleRoutes);
// Every CareerPilot request is recorded on its way out — structural rather than per-handler,
// so an endpoint added next month is in the trail without anybody remembering to add a line.
router.use('/careerpilot', careerPilotActivity, passportRoutes);
router.use('/passport', careerPilotActivity, passportRoutes);   // legacy alias — keeps existing clients working; most member calls still use it, so it is recorded too
router.use('/concept-lessons', conceptLessonRoutes);
router.use('/interactive-lessons', interactiveLessonRoutes);

// ─── Resume Builder ────────────────────────────────────────────────────────────
router.use('/resume', resumeRoutes);
router.use('/career-profile', careerProfileRoutes);
router.use('/placement-partners', placementPartnerRoutes);
router.use('/talent-pool', talentPoolRoutes); // Talent Pool: share candidates with placement offices (admin)
router.use('/talent-portal', talentPortalRoutes); // Talent Portal: what a placement office login sees
router.use('/placement-desk', placementDeskRoutes); // Placement Desk: daily company/drive/outcome register (admin-only + public summary)
router.use('/fees', feeRoutes);

// ─── Scheduled Interviews ─────────────────────────────────────────────────────
router.use('/scheduled-interviews', scheduledInterviewRoutes);
router.use('/recording-logs', recordingLogRoutes);
router.use('/leave-requests', leaveRequestRoutes);
router.use('/playground', playgroundRoutes);

// ─── Admin Utilities ───────────────────────────────────────────────────────────
router.use('/admin/logs', adminLogsRoute);
router.use('/system-settings', systemSettingsRoutes);

export default router;