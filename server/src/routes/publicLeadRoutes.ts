import express, { Request, Response, NextFunction } from 'express';
import multer, { MulterError } from 'multer';
import fs from 'fs';
import path from 'path';
import { rateLimit } from '../middleware/rateLimit';
import { sendWebsiteOtp, verifyWebsiteOtp, submitCourseLead } from '../controllers/publicWebsiteController';
import { getPublicNextBatch } from '../controllers/websiteBatchController';
import {
  getPublicPlacements, getPublicMedia, getPublicTechBattle, getPublicEvents, getPublicCourses, getPublicCourse,
  getPublicTestimonials, getPublicTrainers, getPublicSite, getPublicBrochure,
} from '../controllers/websiteContentController';
import { submitJobApplication, submitHiringRequest, submitInternshipApplication, submitCampus2CareerEnquiry, submitProjectEnquiry } from '../controllers/websiteRequestController';
import { submitPublicLeadForm, getPublicFormConfig, submitWebsiteLead } from '../controllers/publicLeadController';
import { submitLandingLeadHandler } from '../controllers/landingLeadController';
import { requireTrackingKey, receiveWebsiteEvents, deleteWebsiteVisitor } from '../controllers/websiteEventsController';
import { registerForWeeklyQuizFromWebsite, getQuizByToken, startQuizSession, submitQuizByToken, quizHeartbeat } from '../controllers/publicQuizController';

const router = express.Router();

const uploadDir = path.join(__dirname, '..', '..', 'uploads', 'registrations');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  }
});

// 50 MB per file — applies to all file upload fields (College ID Card, Passport-size Photo, etc.)
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

const upload = multer({ storage, limits: { fileSize: MAX_FILE_SIZE_BYTES } });

// Wraps multer.any() and converts MulterError into a clean 413 JSON response
const multipart = (req: Request, res: Response, next: NextFunction) => {
  upload.any()(req, res, (err: any) => {
    if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        message: `File too large. Each file must be 50 MB or smaller. Please reduce the file size and try again.`,
      });
    }
    if (err) return next(err);
    next();
  });
};

// PUBLIC ROUTES — No authentication required
// These are used by external forms, landing pages, and embeddable forms

// Get form configuration (which fields to show)
router.get('/form/:tenantSlug', getPublicFormConfig);

// Submit a lead from an external form
router.post('/form/:tenantSlug', multipart, submitPublicLeadForm);

// Simple hot-lead capture for website contact/enquiry forms (no config needed)
// POST /api/v1/public/:tenantSlug/website-lead
router.post('/:tenantSlug/website-lead', multipart, submitWebsiteLead);

// Ad landing pages (apply.codebegun.com …): one source per page, answers into the lead's fields.
// POST /api/v1/public/:tenantSlug/landing-page-leads — services/landingLeadService.ts
router.post('/:tenantSlug/landing-page-leads', rateLimit('landingLead'), submitLandingLeadHandler);

// Website visitor events from the website's server relay (no browser, no CORS): key → limit → batch.
router.post('/:tenantSlug/website-events', requireTrackingKey, rateLimit('websiteEvents'), receiveWebsiteEvents);
// A visitor's delete request, from the same relay: removes their visitor, sessions and events.
router.delete('/:tenantSlug/website-visitors/:visitorId', requireTrackingKey, rateLimit('websiteEvents'), deleteWebsiteVisitor);

// Course landing pages (FDE): verify the phone by WhatsApp OTP, then submit the lead.
router.post('/:tenantSlug/otp/send', rateLimit('websiteIp'), rateLimit('websiteOtpSend'), sendWebsiteOtp);
router.post('/:tenantSlug/otp/verify', rateLimit('websiteIp'), rateLimit('websiteOtpVerify'), verifyWebsiteOtp);
// The website's "next batch" date and seats (read-only, no personal data; cached 60 s).
router.get('/:tenantSlug/next-batch', rateLimit('websiteRead'), getPublicNextBatch);
// Website Content: placement numbers, companies, placed students, and their images (read-only, published only).
router.get('/:tenantSlug/placements', rateLimit('websiteRead'), getPublicPlacements);
router.get('/:tenantSlug/media/:file', getPublicMedia);
// Course brochure PDFs (uploaded on Website Content > Courses): no login, never expire.
router.get('/:tenantSlug/brochures/:file', rateLimit('websiteRead'), getPublicBrochure);
router.get('/:tenantSlug/tech-battle', rateLimit('websiteRead'), getPublicTechBattle);
router.get('/:tenantSlug/events', rateLimit('websiteRead'), getPublicEvents);
router.get('/:tenantSlug/courses', rateLimit('websiteRead'), getPublicCourses);
router.get('/:tenantSlug/courses/:key', rateLimit('websiteRead'), getPublicCourse);
router.get('/:tenantSlug/testimonials', rateLimit('websiteRead'), getPublicTestimonials);
router.get('/:tenantSlug/trainers', rateLimit('websiteRead'), getPublicTrainers);
router.get('/:tenantSlug/site', rateLimit('websiteRead'), getPublicSite);
router.post('/:tenantSlug/course-lead', rateLimit('websiteIp'), submitCourseLead);
// Website Requests: "Join our team" and "Hire from us" — saved apart from leads; 5 tries an hour per address each.
router.post('/:tenantSlug/job-applications', submitJobApplication);
router.post('/:tenantSlug/hiring-requests', submitHiringRequest);
// Student forms on the website, worked on Website Requests (not leads) — 2026-12-09.
router.post('/:tenantSlug/internship-applications', submitInternshipApplication);
router.post('/:tenantSlug/campus2career-enquiries', submitCampus2CareerEnquiry);
router.post('/:tenantSlug/project-enquiries', submitProjectEnquiry);

// Register for the current weekly/featured public quiz (called from external website)
// POST /api/v1/public/:tenantSlug/weekly-quiz-register
router.post('/:tenantSlug/weekly-quiz-register', multipart, registerForWeeklyQuizFromWebsite);

// Public quiz-taking routes — authenticated via token only (no login required)
router.get('/quiz/:token', getQuizByToken);
router.post('/quiz/:token/start', express.json(), startQuizSession);
router.post('/quiz/:token/submit', express.json(), submitQuizByToken);
router.post('/quiz/:token/heartbeat', express.json(), quizHeartbeat);

export default router;
