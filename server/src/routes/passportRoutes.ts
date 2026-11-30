import express from 'express';
import multer, { MulterError } from 'multer';
import fs from 'fs';
import path from 'path';
import * as staging from '../controllers/careerStagingController';
import { authMiddleware } from '../middleware/auth';
import { tenantMiddleware } from '../middleware/tenantMiddleware';
import { roleGuard } from '../middleware/roleGuard';
import { CP_FEATURES, cpFeatureForRouterPath } from '../config/careerPilotFeatures';
// Applied only where a retry costs money: AI generation, interviews, payment and
// redemption. Ordinary reads are deliberately unlimited — a dashboard that 429s
// under normal use is a worse outage than the spend it was protecting.
import { rateLimit } from '../middleware/rateLimit';
import * as ctrl from '../controllers/passportController';
import * as roadmapV2Admin from '../controllers/roadmapV2AdminController';
import * as careerTrackAdmin from '../controllers/careerTrackAdminController';
import * as assess from '../controllers/passportAssessmentController';
import * as missions from '../controllers/passportMissionController';
import * as roadmap from '../controllers/passportRoadmapController';
import * as practice from '../controllers/passportPracticeController';
import * as interview from '../controllers/passportInterviewController';
import * as trials from '../controllers/trialController';
import * as demoPlans from '../controllers/demoPlanController';
import * as demoAccess from '../controllers/demoAccessController';
import * as jobOpenings from '../controllers/jobOpeningController';
import * as thinkingBank from '../controllers/thinkingBankController';
import * as labsToday from '../services/labTodayService';
import * as interviewPlans from '../controllers/interviewPlanController';
import * as platformLimits from '../controllers/platformLimitsController';
import * as activity from '../controllers/careerPilotActivityController';
import * as learningUnits from '../controllers/conceptLearningUnitController';
import * as resume from '../controllers/passportResumeController';
import * as content from '../controllers/passportContentController';
import * as dashboard from '../controllers/passportDashboardController';
import * as coins from '../controllers/passportCoinController';
import * as funnel from '../controllers/passportFunnelController';
import * as curriculum from '../controllers/pathwayCurriculumController';
import * as pathwayRules from '../controllers/pathwayRulesController';
import * as careerContext from '../controllers/careerContextController';
import * as careerRoles from '../controllers/careerRoleController';
import * as careerSkills from '../controllers/careerSkillController';
import * as roleBlueprints from '../controllers/roleSkillBlueprintController';
import * as skillEvidence from '../controllers/skillEvidenceController';
import * as questionDrafts from '../controllers/skillQuestionDraftController';
import * as questionBank from '../controllers/questionBankController';
import * as stageSkills from '../controllers/stageSkillSetController';
import * as stageCurriculum from '../controllers/stageCurriculumController';
import * as personalized from '../controllers/personalizedAssessmentController';
import * as skillDna from '../controllers/skillDnaController';
import * as readiness from '../controllers/roleReadinessController';
import * as careerRoadmap from '../controllers/careerRoadmapController';
import * as spine from '../controllers/spineController';
import * as learningUnits2 from '../controllers/curriculumLearningUnitController';
import * as videoScripts from '../controllers/videoScriptController';
import * as foundationJourney from '../controllers/foundationJourneyController';
import * as dailyPlan from '../controllers/careerDailyPlanController';
import * as skillResources from '../controllers/careerSkillResourceController';
import * as gamification from '../controllers/gamificationController';
import * as rewardBudget from '../controllers/rewardBudgetController';
import * as rewards from '../controllers/rewardController';
import * as rewardsAdmin from '../controllers/rewardAdminController';
import * as reassessment from '../controllers/reassessmentController';
import * as placement from '../controllers/placementReadinessController';
import * as news from '../controllers/techNewsController';
import * as cq from '../controllers/companyQuestionController';
import * as mt from '../controllers/mockTestController';
import * as prep from '../controllers/companyPreparationController';
import * as cprofile from '../controllers/companyProfileAdminController';
import * as cphealth from '../controllers/careerPilotHealthController';
import * as placementCheck from '../controllers/placementCheckController';
import * as orientation from '../controllers/orientationController';
/* A member's spoken introduction, held on disk only until it reaches storage. */
const orientationTmp = path.join(process.cwd(), 'uploads', 'orientation-tmp');
fs.mkdirSync(orientationTmp, { recursive: true });
const orientationUpload = multer({
  dest: orientationTmp,
  // A minute of video, generously. Anything larger is a mistake rather than an introduction.
  limits: { fileSize: 60 * 1024 * 1024 },
});
import * as cpanalytics from '../controllers/careerPilotAnalyticsController';
import { getMemberProfile, getMemberActivity } from '../controllers/memberProfileController';

const router = express.Router();

/**
 * Session recordings land here only long enough to be streamed to Bunny, then the controller
 * deletes them. Kept off the resume uploader because the limits are nothing alike — a CV is
 * 8 MB of PDF, a few minutes of video is two orders of magnitude bigger.
 */
const INTERVIEW_REC_TMP = 'uploads/careerpilot-interview-tmp';
if (!fs.existsSync(INTERVIEW_REC_TMP)) fs.mkdirSync(INTERVIEW_REC_TMP, { recursive: true });
const recordingUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _f, cb) => cb(null, INTERVIEW_REC_TMP),
    filename: (_req, _f, cb) => cb(null, `iv-${Date.now()}-${Math.round(Math.random() * 1e9)}.webm`),
  }),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (_req, f, cb) => cb(null, /^(video|audio)\//.test(f.mimetype || '')),
});

const RESUME_TMP = 'uploads/resumes';
if (!fs.existsSync(RESUME_TMP)) fs.mkdirSync(RESUME_TMP, { recursive: true });
const resumeUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _f, cb) => cb(null, RESUME_TMP),
    filename: (_req, f, cb) => cb(null, `cp-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(f.originalname)}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, f, cb) => {
    const ok = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/msword',
    ];
    cb(null, ok.includes(f.mimetype));
  },
});
/**
 * Streamed attachment reads, registered BEFORE the auth middleware on purpose.
 *
 * A browser streaming a file from an <a href> or an <img src> cannot send an Authorization
 * header, so this route authorises itself from the signed `t` parameter instead: a ticket
 * naming one file, valid for ten minutes, issued only to a signed-in caller by the
 * attachment-token route below.
 *
 * ORDER IS THE WHOLE POINT. Registered after the router.use on the next line, every request
 * would be rejected for the missing header this design exists to avoid — the ticket would
 * never be reached, and large attachments would simply not open.
 */
router.get('/skill-resources/attachment-file/:folder/:name', skillResources.streamAttachment);

/**
 * Media embedded in learning content — public by URL, no ticket, images and video only.
 *
 * Registered here for the same reason as the line above: a request for it carries no header to
 * authenticate with. An `<img src>` in a page cannot send one, and a `<video src>` the browser
 * seeks in cannot either. The ticketed route stays as it is for handouts; this one refuses
 * every type that is not media, so widening it cannot widen those.
 */
router.get('/skill-resources/media/:folder/:name', skillResources.streamPublicMedia);
router.get('/skill-resources/media/:folder/:name/qualities', skillResources.mediaQualities);
router.get('/skill-resources/media/:folder/:name/q/:height', skillResources.streamMediaQuality);

router.use(authMiddleware, tenantMiddleware);

/**
 * Permission map (see roleGuard.ts → PERMISSION_GROUPS.careerPassport):
 *   manage_passport            config, pathways, missions, assessment bank
 *   manage_passport_categories scoring categories (weights change every score)
 *   view_passport_members    the members list
 *   view_passport_funnel     the drop-off funnel + bulk contact export
 *   convert_passport_member  granting a membership without payment
 *   use_passport             the member-facing surfaces
 *
 * These used to be hardcoded `['SUPER_ADMIN','TENANT_ADMIN','STAFF'].includes(role)`
 * checks inside the controllers, which bypassed custom roles entirely and were
 * invisible to the Roles & Permissions screen.
 */
const MANAGE = roleGuard(['manage_passport']);
/** The write guard of one CareerPilot feature: the umbrella key, or that feature's own key (config/careerPilotFeatures.ts). */
const MANAGE_FOR: Record<string, ReturnType<typeof roleGuard>> = Object.fromEntries(
  CP_FEATURES.filter((f) => f.perm).map((f) => [f.key, roleGuard(['manage_passport', f.perm as string])]),
);
const MEMBER = roleGuard(['use_passport']);
// Category edits change how every member's score is computed, so they carry their own
// permission rather than riding on manage_passport.
const MANAGE_CATEGORIES = roleGuard(['manage_passport_categories']);
const FUNNEL = roleGuard(['view_passport_funnel']);
const REROUTE = roleGuard(['reroute_passport_members']);

/**
 * Writes to a GLOBAL, cross-tenant resource.
 *
 * The skill catalogue is deliberately not tenant-scoped, so one admin's edit is every
 * tenant's edit. manage_passport is held by tenant admins whose authority stops at their own
 * tenant, so it cannot open these. Only a super admin, or a role a super admin gave the
 * matching key below, can. These keys are in SUPER_ADMIN_GRANTED, so no institute admin can
 * hand them out, and a super admin always holds them.
 */
const SKILL_CATALOGUE = roleGuard(['manage_skill_catalogue']);
const MEMBER_ACTIVITY = roleGuard(['view_member_activity']);
const DEMO_ACCOUNTS = roleGuard(['manage_demo_accounts']);
/** CareerPilot Limits: mock interview and Thinking Lab limits for every institute. Only a super admin can give this key. */
const LIMITS = roleGuard(['manage_careerpilot_limits']);

// ── Drop-off funnel — who stopped where, and who to contact about it ──


// Admin config + members
router.get('/config',    MANAGE_FOR.cpSetup, ctrl.getConfig);
router.put('/config',    MANAGE_FOR.cpSetup, ctrl.updateConfig);
// Roadmap V2: settings overview and topic priorities (settings themselves save through PUT /config).
router.get('/admin/roadmap-v2',                          MANAGE_FOR.cpMembers, roadmapV2Admin.getOverview);
router.get('/admin/topic-priorities/:stage',             MANAGE_FOR.cpContent, roadmapV2Admin.listTopics);
router.put('/admin/topic-priorities/:stage/:topicCode',  MANAGE_FOR.cpContent, roadmapV2Admin.updateTopic);
router.get('/admin/topic-priorities-draft',              MANAGE_FOR.cpContent, roadmapV2Admin.previewDraft);
router.post('/admin/topic-priorities-draft',             MANAGE_FOR.cpContent, roadmapV2Admin.applyDraftNow);
// Rebuild roadmaps as V2: one member (preview, then apply) or every V1 roadmap in the background.
router.get('/admin/students/:studentId/roadmap-rebuild',  MANAGE_FOR.cpMembers, roadmapV2Admin.previewRebuild);
router.post('/admin/students/:studentId/roadmap-rebuild', MANAGE_FOR.cpMembers, roadmapV2Admin.applyRebuild);
router.get('/admin/roadmap-rebuild',                      MANAGE_FOR.cpMembers, roadmapV2Admin.bulkRebuildStatus);
router.post('/admin/roadmap-rebuild',                     MANAGE_FOR.cpMembers, roadmapV2Admin.startBulkRebuildNow);
// Career tracks (Year 3 and 4): tracks, their skill packs, coverage, and a student's track.
router.get('/admin/career-tracks',                    MANAGE_FOR.cpContent, careerTrackAdmin.listTracks);
router.post('/admin/career-tracks',                   MANAGE_FOR.cpContent, careerTrackAdmin.createTrack);
router.put('/admin/career-tracks/:key',               MANAGE_FOR.cpContent, careerTrackAdmin.updateTrack);
router.delete('/admin/career-tracks/:key',            MANAGE_FOR.cpContent, careerTrackAdmin.deleteTrack);
router.post('/admin/skill-packs',                     MANAGE_FOR.cpContent, careerTrackAdmin.savePack);
router.put('/admin/skill-packs/:key',                 MANAGE_FOR.cpContent, careerTrackAdmin.savePack);
router.delete('/admin/skill-packs/:key',              MANAGE_FOR.cpContent, careerTrackAdmin.deletePack);
router.get('/admin/skill-packs/:key/coverage',        MANAGE_FOR.cpContent, careerTrackAdmin.packCoverage);
router.get('/admin/career-topics',                    MANAGE_FOR.cpContent, careerTrackAdmin.searchTopics);
router.put('/admin/students/:studentId/career-track', MANAGE_FOR.cpMembers, careerTrackAdmin.setStudentTrackAdmin);

// ── Mock interview plans: how many sittings a member gets and how each is composed,
//    targeted by year / course / branch / role. Ordinary CareerPilot configuration, so
//    MANAGE — like the config screen it is edited from. `reorder` is declared before the
//    :id routes so it is not swallowed by them as an id. ──
// ── Concept Learning Units: the ordered journey for a concept. MANAGE, like every other
//    authoring surface — publishing one changes what students are taught. Saving is a whole
//    unit at a time because reordering three steps is one intention, not three requests. ──
router.get('/concept-learning-units/concepts',            MANAGE_FOR.cpContent, learningUnits.listConcepts);
router.get('/concept-learning-units/analytics',           MANAGE_FOR.cpContent, learningUnits.analytics);
router.get('/concept-learning-units/by-skill/:skillKey',  MANAGE_FOR.cpContent, learningUnits.getBySkill);
router.put('/concept-learning-units/by-skill/:skillKey',  MANAGE_FOR.cpContent, learningUnits.saveBySkill);
router.get('/concept-learning-units/:id/readiness',       MANAGE_FOR.cpContent, learningUnits.readiness);
router.get('/concept-learning-units/:id/preview',         MANAGE_FOR.cpContent, learningUnits.preview);
router.post('/concept-learning-units/:id/publish',        MANAGE_FOR.cpContent, learningUnits.publish);
router.post('/concept-learning-units/:id/archive',        MANAGE_FOR.cpContent, learningUnits.archive);
// The member's own progress through a concept. MEMBER, and scoped to the caller.
router.get('/me/concept-journey/:skillKey',               MEMBER, learningUnits.myJourney);

// ── Activity trail: what a person actually did, in order, from the first page view.
//    MANAGE, like every other admin surface here — it carries names, emails and addresses. ──
router.get('/admin/activity/sessions',            MANAGE_FOR.cpMembers, activity.sessions);
router.get('/admin/activity/summary',             MANAGE_FOR.cpMembers, activity.summary);
router.get('/admin/activity/timeline/:visitorId', MANAGE_FOR.cpMembers, activity.timeline);
// The journey funnel: where people drop, step by step. The lists carry names and phone numbers, so they take the
// same permission as the drop-off funnel's contact lists.
router.get('/admin/journey',                      MANAGE_FOR.cpMembers, activity.journey);
router.get('/admin/journey/dropped',              FUNNEL, activity.journeyDropped);
// The beacon again, for members who ARE signed in: same handler, but this router has already
// resolved the user, so the row is attributed rather than anonymous.
router.post('/activity', activity.ingest);

router.get('/interview-plans',          MANAGE_FOR.cpContent, interviewPlans.list);
router.get('/interview-plans/preview',  MANAGE_FOR.cpContent, interviewPlans.preview);
router.post('/interview-plans',         MANAGE_FOR.cpContent, interviewPlans.create);
router.put('/interview-plans/reorder',  MANAGE_FOR.cpContent, interviewPlans.reorder);
router.put('/interview-plans/:id',      MANAGE_FOR.cpContent, interviewPlans.update);
router.delete('/interview-plans/:id',   MANAGE_FOR.cpContent, interviewPlans.remove);
// The super admin's limits for every institute: interview plans (same editor, platform scope) and the rest.
router.get('/platform/limits',                    LIMITS, platformLimits.getLimits);
router.put('/platform/limits',                    LIMITS, platformLimits.updateLimits);
router.get('/platform/interview-plans',           LIMITS, interviewPlans.asPlatform, interviewPlans.list);
router.get('/platform/interview-plans/preview',   LIMITS, interviewPlans.asPlatform, interviewPlans.preview);
router.post('/platform/interview-plans',          LIMITS, interviewPlans.asPlatform, interviewPlans.create);
router.put('/platform/interview-plans/reorder',   LIMITS, interviewPlans.asPlatform, interviewPlans.reorder);
router.put('/platform/interview-plans/:id',       LIMITS, interviewPlans.asPlatform, interviewPlans.update);
router.delete('/platform/interview-plans/:id',    LIMITS, interviewPlans.asPlatform, interviewPlans.remove);
// ── Day-by-day curriculum per pathway. Authored days override the generator. ──
router.get('/curriculum',                     MANAGE_FOR.cpContent, curriculum.listPathwayCurricula);
router.get('/curriculum/:pathwayKey',         MANAGE_FOR.cpContent, curriculum.getPathwayCurriculum);
router.put('/curriculum/:pathwayKey',         MANAGE_FOR.cpContent, curriculum.savePathwayCurriculum);
router.post('/curriculum/:pathwayKey/move',   MANAGE_FOR.cpContent, curriculum.movePathwayDay);
router.post('/curriculum/:pathwayKey/copy',   MANAGE_FOR.cpContent, curriculum.copyPathwayCurriculum);
router.post('/curriculum/:pathwayKey/draft',  MANAGE_FOR.cpContent, curriculum.draftPathwayCurriculum);

// ── Who each pathway serves. Rules save through the content endpoint; these support
//    writing them: the vocabulary, a dry-run against real members, and re-routing. ──
// ── Career roles. Ordinary CareerPilot configuration, so MANAGE rather than a new
//    permission: unlike category weights or a member re-route, changing a role rewrites
//    nothing that already exists — it only changes what future students are offered. ──
// ── Canonical skill graph. The catalogue is GLOBAL — one shared taxonomy, so that
//    JAVA_OOP means the same thing in every tenant. Reading it is ordinary CareerPilot
//    admin work; WRITING it changes what every tenant sees, which is a platform-wide
//    act and follows the same SUPER_ADMIN rule as system settings. ──
/**
 * What a student WITHOUT a target role is measured against. The role blueprint answered
 * that question for everyone else; a first-year who says "I'm not sure yet" had no list at
 * all, and so no assessment and no roadmap.
 */
router.get('/stage-skill-sets',         MANAGE_FOR.cpCareerMap,      stageSkills.list);
router.get('/stage-skill-sets/:stage',  MANAGE_FOR.cpCareerMap,      stageSkills.get);
router.put('/stage-skill-sets/:stage',  SKILL_CATALOGUE, stageSkills.save);

/**
 * ── One stage, whole: modules, topics, the skills each teaches, and what can measure them ──
 *
 * The curriculum and the stage skill set were two screens with nothing joining them, so
 * "Web Fundamentals teaches six skills and none of them can be assessed" was a fact you could
 * only reach by opening both and comparing by hand.
 *
 * ── WHY THESE WRITES ARE MANAGE AND NOT SUPER_ADMIN ───────────────────────────────────────
 *
 * They were SUPER_ADMIN, and that was an over-application of a guard written for something
 * else. Read its definition above: it exists because the SKILL CATALOGUE is global, so one
 * admin's edit is every tenant's edit, and no tenant-scoped permission can express that. A
 * stage curriculum is the opposite — it is a LearningCurriculum belonging to one tenant, and
 * editing it changes nothing for anybody else.
 *
 * The cost of the mismatch was concrete: Learning Unit authoring is MANAGE, so a curriculum
 * author could write the units of a topic but could not create the topic to put them in. Half
 * a hierarchy behind one permission and half behind another is not a security boundary; it is
 * a workflow that has to be completed by somebody else or by writing to Mongo by hand.
 *
 * The genuinely global routes below — the skill catalogue and the stage skill set — keep
 * SUPER_ADMIN, because for those the original argument still holds exactly.
 */
router.get('/stage-curriculum',                              MANAGE_FOR.cpCareerMap, stageCurriculum.listStages);
router.get('/stage-curriculum/:stage',                       MANAGE_FOR.cpCareerMap, stageCurriculum.getStage);
router.put('/stage-curriculum/:stage/modules',               MANAGE_FOR.cpCareerMap, express.json(), stageCurriculum.putModule);
router.post('/stage-curriculum/:stage/modules/reorder',      MANAGE_FOR.cpCareerMap, express.json(), stageCurriculum.postModuleOrder);
router.delete('/stage-curriculum/:stage/modules/:moduleCode', MANAGE_FOR.cpCareerMap, stageCurriculum.removeModule);
router.post('/stage-curriculum/:stage/topics',               MANAGE_FOR.cpCareerMap, express.json(), stageCurriculum.postTopic);
router.post('/stage-curriculum/:stage/topics/reorder',       MANAGE_FOR.cpCareerMap, express.json(), stageCurriculum.postTopicOrder);
router.put('/stage-curriculum/:stage/topics/:topicId',       MANAGE_FOR.cpCareerMap, express.json(), stageCurriculum.putTopic);
router.delete('/stage-curriculum/:stage/topics/:topicId',    MANAGE_FOR.cpCareerMap, stageCurriculum.removeTopic);

router.get('/skills',             MANAGE_FOR.cpCareerMap,        careerSkills.listSkills);
router.get('/skills/:key/usage',  MANAGE_FOR.cpCareerMap,        careerSkills.skillUsage);
router.post('/skills',            SKILL_CATALOGUE,   careerSkills.createSkill);
router.put('/skills/:id',         SKILL_CATALOGUE,   careerSkills.updateSkill);
router.delete('/skills/:id',      SKILL_CATALOGUE,   careerSkills.deleteSkill);
router.post('/skills/seed',       SKILL_CATALOGUE,   careerSkills.seedSkills);

// ── Role readiness (Module 8). Derived on every request from Skill DNA and the
//    published blueprint — nothing is stored, so a new blueprint or new evidence changes
//    the next answer with nothing to invalidate. The role comes from stored context. ──
router.get('/me/readiness',                     MEMBER, readiness.getMyRoleReadiness);

/**
 * ── The student's ninety days ──
 *
 * MEMBER, and read-only. A student may see their own journey and nothing else: the routes take
 * no student id, so there is no parameter to tamper with, and the composer internals that
 * produced the plan are not on these responses at all.
 */
router.get('/me/foundation-journey',            MEMBER, foundationJourney.getMyJourney);
router.get('/me/foundation-journey/day/:dayNumber', MEMBER, foundationJourney.getMyJourneyDay);
router.get('/students/:studentId/readiness',    MANAGE_FOR.cpMembers, readiness.getStudentRoleReadiness);
// One member's full picture for staff: account, CareerPilot setup, membership, payments, progress.
router.get('/admin/students/:studentId/profile', MANAGE_FOR.cpMembers, getMemberProfile);
// Everything one member has done (pages, actions, API calls, videos) — the super admin's view.
router.get('/admin/students/:studentId/activity', MEMBER_ACTIVITY, getMemberActivity);

// ── 90-day roadmap (Module 9). The PLANNING layer: what to achieve over the window, in
//    canonical skills. Distinct from `/roadmap` below, which is the mission journey — that
//    answers "what do I do today" and is untouched by any of this. Unlike readiness, a plan
//    is STORED: it is a commitment over time, and deriving it would silently rewrite
//    yesterday's plan whenever today's evidence changed. Generation is always explicit and
//    takes no parameters — role, gaps and capacity are all resolved server-side. ──
// ── Daily execution (Module 10). The roadmap says what to achieve over 90 days; this says
//    what to do today. Selection is deterministic in (active roadmap, date, prior
//    completions), so nothing is materialised and a refresh returns the same list.
//    Completions go through the SAME completeMissionOnce the legacy missions use, so XP,
//    streak and the once-per-key guarantee are inherited rather than rebuilt. ──
// ── Gamification (Module 11). XP is the ENGAGEMENT score: configurable, ledgered and
//    non-redeemable. Coins remain the reward currency on their own engine, and nothing here
//    converts between them. No student route awards anything — every award happens inside a
//    trusted server flow that already proved the work was done. ──
// ── Rewards and redemption (Module 12). COINS buy things; XP never does. A redemption is
//    a saga across stock, the tenant budget, the member's annual allowance and the coin
//    balance — Mongo here is standalone, so each step is separately atomic and separately
//    reversible rather than wrapped in a transaction. Students send a reward key and an
//    intent token; every price and limit is resolved server-side. ──
router.get('/me/rewards',                 MEMBER, rewards.getRewardCatalogue);
router.post('/me/rewards/:key/redeem',    MEMBER, rateLimit('redemption'), rewards.redeemRewardForMe);
router.get('/me/redemptions',             MEMBER, rewards.getMyRedemptions);

router.get('/rewards/admin',                              MANAGE_FOR.cpSetup, rewardsAdmin.listRewardsAdmin);
router.post('/rewards/admin',                             MANAGE_FOR.cpSetup, rewardsAdmin.createReward);
router.put('/rewards/admin/:key',                         MANAGE_FOR.cpSetup, rewardsAdmin.updateReward);
router.get('/rewards/admin/redemptions',                  MANAGE_FOR.cpSetup, rewardsAdmin.listRedemptions);
router.post('/rewards/admin/redemptions/:id/fulfill',     MANAGE_FOR.cpSetup, rewardsAdmin.fulfill);
router.post('/rewards/admin/redemptions/:id/cancel',      MANAGE_FOR.cpSetup, rewardsAdmin.cancel);
// Recovery for a saga interrupted by a process failure. Re-runs the saga; never hand-edits.
router.get('/rewards/admin/stranded',                     MANAGE_FOR.cpSetup, rewardsAdmin.listStranded);
router.post('/rewards/admin/redemptions/:id/recover',     MANAGE_FOR.cpSetup, rewardsAdmin.recover);

router.get('/me/gamification',            MEMBER, gamification.getMyGamification);
router.get('/me/gamification/xp-history', MEMBER, gamification.getMyXpHistory);
router.get('/me/leaderboard',             MEMBER, gamification.getMyLeaderboard);

router.get('/gamification/admin',                       MANAGE_FOR.cpSetup, gamification.getAdminGamification);
router.get('/gamification/admin/overview',              MANAGE_FOR.cpSetup, gamification.getAdminOverview);
router.put('/gamification/admin/rules/:eventKey',       MANAGE_FOR.cpSetup, gamification.updateXpRule);
router.put('/gamification/admin/badges/:key',           MANAGE_FOR.cpSetup, gamification.updateBadge);
router.post('/gamification/admin/badges',               MANAGE_FOR.cpSetup, gamification.createBadge);
router.delete('/gamification/admin/badges/:key',        MANAGE_FOR.cpSetup, gamification.deleteBadge);
router.put('/gamification/admin/badges-order',          MANAGE_FOR.cpSetup, gamification.reorderBadges);
router.put('/gamification/admin/levels',                MANAGE_FOR.cpSetup, gamification.updateLevelNames);
router.put('/gamification/admin/leaderboard',           MANAGE_FOR.cpSetup, gamification.updateLeaderboardSettings);
router.put('/gamification/admin/task-xp',               MANAGE_FOR.cpSetup, gamification.updateTaskXp);
router.put('/gamification/admin/lab-streak',            MANAGE_FOR.cpSetup, gamification.updateLabStreak);
router.put('/gamification/admin/lab-daily',             MANAGE_FOR.cpSetup, gamification.updateLabDaily);
// Both labs' progress today, for My N Days and the Communication Lab (services/labTodayService).
router.get('/labs/today',                               MEMBER, labsToday.labsToday);
// One task's XP is set where the task is built, so content editors may price it too.
router.get('/gamification/task-prices',                 MANAGE_FOR.cpContent, gamification.getTaskPrices);
router.put('/gamification/task-prices/override',        MANAGE_FOR.cpContent, gamification.setTaskOverride);
router.delete('/gamification/task-prices/override',     MANAGE_FOR.cpContent, gamification.clearTaskOverride);

// Reward budget is a financial control: admin-only, and invisible to members.
router.get('/gamification/admin/reward-budget',          MANAGE_FOR.cpSetup, rewardBudget.getRewardBudget);
router.put('/gamification/admin/reward-budget',          MANAGE_FOR.cpSetup, rewardBudget.updateRewardBudget);
router.post('/gamification/admin/reward-budget/preview', MANAGE_FOR.cpSetup, rewardBudget.previewRewardBudget);

router.get('/me/plan/today',                    MEMBER, dailyPlan.getMyDailyPlan);
router.post('/me/plan/complete',                MEMBER, dailyPlan.completeMyDailyMission);

// ── Canonical skill → executable resource mapping (Module 10). Deliberately explicit:
//    nothing is inferred from titles, and an unmapped objective is reported as a
//    configuration gap rather than filled with a plausible guess. ──
/**
 * Notes attachments.
 *
 * A generous 25MB cap: a scanned PDF handout or a slide deck routinely exceeds the few
 * megabytes an image needs, and an admin hitting a silent limit mid-upload learns nothing
 * from it. The extension whitelist lives in the controller so the error can name what IS
 * allowed rather than only what was refused.
 */
const CONCEPT_ATTACH_TMP = 'uploads/tmp-concept';
if (!fs.existsSync(CONCEPT_ATTACH_TMP)) fs.mkdirSync(CONCEPT_ATTACH_TMP, { recursive: true });

/**
 * 1GB, matching what the vhost already permits (`client_max_body_size 1200M`).
 *
 * A cap below the proxy's buys nothing except a refusal, and recorded lecture video is
 * routinely this size. The number is only safe because nothing on the upload path holds a
 * whole file in memory: multer spools to disk, and the controller streams from there to its
 * destination. An earlier version read the temp file into a Buffer, which at this size would
 * have taken the process out rather than returned an error.
 *
 * DISK IS THE REAL LIMIT NOW. These land on the shared `uploads_data` volume, so a handful
 * of gigabyte attachments is a full disk and a dead server for every tenant on the box.
 */
const CONCEPT_ATTACH_MAX_MB = 1024;

const conceptAttachUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _f, cb) => cb(null, CONCEPT_ATTACH_TMP),
    filename: (_req, f, cb) =>
      cb(null, `ca-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(f.originalname || '')}`),
  }),
  limits: { fileSize: CONCEPT_ATTACH_MAX_MB * 1024 * 1024 },
});

/**
 * Turn a multer rejection into JSON.
 *
 * Without this, an oversized file leaves multer throwing into Express's default handler,
 * which answers with an HTML error page. The browser then has no `message` to read and the
 * admin is told only "could not be uploaded" — a refusal that does not say what to change.
 * The same wrapper is used by the battle and lead upload routes.
 */
const conceptAttach = (req: any, res: any, next: any) =>
  conceptAttachUpload.single('file')(req, res, (err: any) => {
    if (err instanceof MulterError) {
      return res.status(413).json({
        message: err.code === 'LIMIT_FILE_SIZE'
          ? `That file is larger than ${Math.round(CONCEPT_ATTACH_MAX_MB / 1024)}GB.`
          : `Upload rejected: ${err.code}.`,
      });
    }
    if (err) return res.status(400).json({ message: err.message || 'Upload failed.' });
    next();
  });

router.post('/skill-resources/attachments', MANAGE_FOR.cpCareerMap, conceptAttach, skillResources.uploadAttachment);
/**
 * Readable by any signed-in member, not just an admin: the same file is what a student
 * opens from their daily plan, and a second route serving identical bytes would be one
 * more thing to keep in step.
 */
router.get('/skill-resources/attachments/:folder/:name', MEMBER, skillResources.downloadAttachment);

/** Issuing a ticket needs a real session; spending it does not. See above router.use. */
router.post('/skill-resources/attachment-token', MEMBER, skillResources.issueAttachmentToken);

/**
 * One material, for the member it was written for. Materials without an external URL used
 * to be dropped by the mission engine, so an admin could author a lesson with nowhere to
 * open it; this is that destination. The audience is re-checked server-side.
 */
router.get('/me/material/:id',            MEMBER, skillResources.getMemberMaterial);

router.get('/skill-resources',            MANAGE_FOR.cpCareerMap, skillResources.listSkillResources);
router.get('/skill-resources/concepts',   MANAGE_FOR.cpCareerMap, skillResources.listConcepts);
router.get('/skill-resources/audience-options', MANAGE_FOR.cpCareerMap, skillResources.listAudienceOptions);
router.get('/skill-resources/catalogue',  MANAGE_FOR.cpCareerMap, skillResources.listMappableResources);
router.post('/skill-resources',           MANAGE_FOR.cpCareerMap, skillResources.createSkillResource);
router.put('/skill-resources/:id',        MANAGE_FOR.cpCareerMap, skillResources.updateSkillResource);
router.delete('/skill-resources/:id',     MANAGE_FOR.cpCareerMap, skillResources.deleteSkillResource);

// ── Skill check-ins and adaptive replanning (Module 13). A check-in is the SAME Module 6
//    generator aimed at fewer skills; it never writes a score and never replans. New evidence
//    may change Skill DNA and readiness, and the roadmap a student is following moves only
//    when they explicitly ask through the existing replan endpoint below. ──
router.get('/me/reassessment/status',              MEMBER, reassessment.getReassessmentStatus);
router.post('/me/reassessment/start',              MEMBER, rateLimit('aiGenerate'), reassessment.startMyReassessment);
router.get('/me/reassessment/history',             MEMBER, reassessment.getMyReassessmentHistory);
router.get('/me/reassessment/:attemptId/result',   MEMBER, reassessment.getMyReassessmentResult);
router.get('/me/roadmap/replan-status',            MEMBER, reassessment.getReplanStatus);

router.get('/students/:studentId/reassessment',           MANAGE_FOR.cpMembers, reassessment.getStudentReassessment);
router.post('/students/:studentId/reassessment/override', MANAGE_FOR.cpMembers, reassessment.overrideReassessment);

// ── Placement readiness (Module 14). THREE figures, never blended: can you do the job
//    (Module 8), does your resume show it, and can you show it under interview conditions.
//    All read-only — a resume is a claim and moves no score. Interview performance DOES
//    become evidence, but only through Module 7, and only from a role interview whose areas
//    were drawn from the role blueprint. ──
router.get('/me/placement-readiness',    MEMBER, placement.getMyPlacementReadiness);
router.get('/me/resume-readiness',       MEMBER, placement.getMyResumeReadiness);
router.get('/me/interview/coverage',     MEMBER, placement.getMyInterviewCoverage);
router.get('/students/:studentId/placement-readiness', MANAGE_FOR.cpMembers, placement.getStudentPlacementReadiness);

/**
 * The ninety-day spine. Read only — nothing here creates a plan, because there is nothing to
 * create: it is derived from published day-units and the student's own evidence each time.
 */
router.get('/me/spine',                         MEMBER, spine.getMySpine);
/** For the people authoring the curriculum, not for a student. */
router.get('/spine/coverage',                   MANAGE_FOR.cpCareerMap, spine.getSpineCoverage);

/**
 * Authoring the mega curriculum's Learning Units. MANAGE throughout — these routes decide what
 * every student is eventually taught.
 *
 * Static segments before the parameterised one, so 'options' and 'reorder' can never be captured
 * as a unitCode. The same ordering rule the adaptive routes above already keep.
 *
 * NOTHING HERE SCHEDULES. There is no route that sets a day number, because a Learning Unit
 * belongs to the master curriculum and a day belongs to one student's plan.
 */
router.get('/curriculum-units',                     MANAGE_FOR.cpContent, learningUnits2.listUnits);
router.get('/curriculum-units/options',             MANAGE_FOR.cpContent, learningUnits2.unitOptions);
// What a student of each direction actually receives — the personalisation gap, measured.
router.get('/curriculum-units/direction-coverage', MANAGE_FOR.cpContent, learningUnits2.directionCoverageReport);
router.post('/curriculum-units/reorder',            MANAGE_FOR.cpContent, express.json(), learningUnits2.reorderUnits);
router.get('/curriculum-units/:unitCode',           MANAGE_FOR.cpContent, learningUnits2.getUnit);
router.put('/curriculum-units/:unitCode',           MANAGE_FOR.cpContent, express.json(), learningUnits2.saveUnit);
router.post('/curriculum-units/:unitCode/publish',  MANAGE_FOR.cpContent, learningUnits2.publishUnit);
router.post('/curriculum-units/:unitCode/status',   MANAGE_FOR.cpContent, express.json(), learningUnits2.setUnitStatus);
router.get('/curriculum-units/:unitCode/content',    MANAGE_FOR.cpContent, learningUnits2.unitContent);
// Read-only: the day this unit gives a student, built as a journey day is built. Writes nothing.
router.get('/curriculum-units/:unitCode/student-preview', MANAGE_FOR.cpContent, learningUnits2.unitStudentPreview);
/* Registered BEFORE the :contentId route below, or "reorder" is read as a content id. */
router.post('/curriculum-units/:unitCode/content/reorder', MANAGE_FOR.cpContent, express.json(), learningUnits2.reorderUnitContent);
router.post('/curriculum-units/:unitCode/content/:contentId',   MANAGE_FOR.cpContent, learningUnits2.attachContent);
router.delete('/curriculum-units/:unitCode/content/:contentId', MANAGE_FOR.cpContent, learningUnits2.detachContent);
// The day's video shooting script — admin-only; nothing a student can reach reads VideoScript.
router.get('/curriculum-units/:unitCode/script',    MANAGE_FOR.cpContent, videoScripts.getScript);
router.put('/curriculum-units/:unitCode/script',    MANAGE_FOR.cpContent, express.json({ limit: '1mb' }), videoScripts.saveScript);
router.delete('/curriculum-units/:unitCode/script', MANAGE_FOR.cpContent, videoScripts.deleteScript);

/**
 * ── What a unit MEASURES with ──
 *
 * Ordered before the bare `/:unitCode` delete for the same reason the content routes are: a
 * more specific path has to be registered first or the shorter one swallows it.
 *
 * These are what made a CHECKPOINT unit authorable at all. Its readiness rule is "something
 * measures this" at every rung, so without a way to bind a quiz it could not reach TEACHABLE,
 * could not be published, and no screen explained why. The rule is unchanged; the missing
 * half was the binding.
 */
router.get('/curriculum-units/:unitCode/assessments',    MANAGE_FOR.cpContent, learningUnits2.unitAssessments);
router.post('/curriculum-units/:unitCode/assessments',   MANAGE_FOR.cpContent, express.json(), learningUnits2.createUnitAssessment);
router.post('/curriculum-units/:unitCode/quiz/:quizId',           MANAGE_FOR.cpContent, learningUnits2.bindUnitQuiz);
router.delete('/curriculum-units/:unitCode/quiz/:quizId',         MANAGE_FOR.cpContent, learningUnits2.unbindUnitQuiz);
router.post('/curriculum-units/:unitCode/assignment/:assignmentId',   MANAGE_FOR.cpContent, learningUnits2.bindUnitAssignment);
router.delete('/curriculum-units/:unitCode/assignment/:assignmentId', MANAGE_FOR.cpContent, learningUnits2.unbindUnitAssignment);

router.delete('/curriculum-units/:unitCode',        MANAGE_FOR.cpContent, learningUnits2.deleteUnit);

router.get('/me/roadmap',                       MEMBER, careerRoadmap.getMyRoadmap);
router.post('/me/roadmap/generate',             MEMBER, careerRoadmap.generateMyRoadmap);
router.post('/me/roadmap/replan',               MEMBER, careerRoadmap.replanMyRoadmap);
router.get('/students/:studentId/roadmap',      MANAGE_FOR.cpMembers, careerRoadmap.getStudentRoadmap);
router.get('/students/:studentId/foundation-journey', MANAGE_FOR.cpMembers, foundationJourney.getStudentJourney);

// ── Student skill evidence and Skill DNA (Module 7). Submitting grades the paper and
//    projects it into canonical skill evidence; the projection is derived state and never
//    costs a student their submission if it fails. Rebuild/reproject are admin recovery. ──
router.post('/me/assessment/personalized/submit', MEMBER, skillDna.submitPersonalizedAssessment);
router.get('/me/skills',                          MEMBER, skillDna.getMySkillDna);
router.get('/students/:studentId/skills',                    MANAGE_FOR.cpMembers, skillDna.getStudentSkillDna);
router.get('/students/:studentId/skills/:skillKey',          MANAGE_FOR.cpMembers, skillDna.explainStudentSkill);
router.post('/students/:studentId/skills/rebuild',           MANAGE_FOR.cpMembers, skillDna.rebuildStudentSkillDna);
router.post('/assessments/:assessmentId/reproject',          MANAGE_FOR.cpAssessment, skillDna.reprojectAssessment);

// ── Personalised assessment generation (Module 6). A SEPARATE flow: the existing
//    assessment endpoints are untouched, so incomplete evidence mapping cannot break a
//    working exam. Role, stage and questions are all resolved server-side. ──
// Preflight for the onboarding CTA — read-only, no generation, so no aiGenerate limit.
router.get('/me/assessment/personalized/availability', MEMBER, personalized.checkPersonalizedAssessmentAvailability);
/* The placement check: a paper a member asks for on a topic they believe they already know. */
// ── Orientation: the welcome days before Day 1. Mandatory for a new member, offered to
//    anybody already learning; see orientationService. ──
router.get('/me/orientation',          MEMBER, orientation.getMyOrientation);
router.post('/me/orientation/recording', MEMBER, orientationUpload.single('recording'), orientation.uploadRecording);
router.get('/me/orientation/recording/:day/:itemKey', MEMBER, orientation.streamRecording);
router.post('/me/orientation/item',    MEMBER, orientation.completeItem);
router.post('/me/orientation/day',     MEMBER, orientation.completeDay);
router.get('/orientation',             MANAGE_FOR.cpContent, orientation.getProgram);
router.put('/orientation',             MANAGE_FOR.cpContent, orientation.saveProgram);
router.post('/orientation/reset',      MANAGE_FOR.cpContent, orientation.resetProgram);

router.get('/me/placement-check/day/:day',  MEMBER, placementCheck.checkPlacementAvailability);
router.post('/me/placement-check/start',     MEMBER, placementCheck.startPlacement);
router.post('/me/placement-check/submit',    MEMBER, placementCheck.submitPlacement);
router.post('/me/assessment/personalized/start', MEMBER, rateLimit('aiGenerate'), personalized.startPersonalizedAssessment);
// Saving is not submitting: status is untouched and nothing is graded. It exists so a
// refresh, a dead battery or a shared machine cannot cost somebody a half-finished paper.
router.put('/me/assessment/personalized/answers', MEMBER, personalized.savePersonalizedAnswers);
router.get('/me/assessment/personalized',        MEMBER, personalized.getMyPersonalizedAssessment);
router.post('/assessment/personalized/preview',  MANAGE_FOR.cpAssessment, personalized.previewPersonalizedAssessment);
router.get('/assessment/personalized/policies',  MANAGE_FOR.cpAssessment, personalized.listPolicies);
// Admin-editable paper shape — question count, skill count, difficulty mix, optional timer.
router.get('/assessment/policies/editable',      MANAGE_FOR.cpAssessment, personalized.getEditablePolicies);
router.put('/assessment/policies/editable',      MANAGE_FOR.cpAssessment, personalized.saveEditablePolicies);

// ── Assessment skill evidence: which content measures which canonical skill. Additive
//    configuration — the live assessment generator does not read it, so incomplete
//    mapping can never break a working exam. Tenant-scoped, following the content. ──
router.get('/skill-evidence',            MANAGE_FOR.cpCareerMap, skillEvidence.listEvidence);
router.get('/skill-evidence/coverage',   MANAGE_FOR.cpCareerMap, skillEvidence.coverage);
router.get('/skill-evidence/candidates', MANAGE_FOR.cpCareerMap, skillEvidence.candidates);
router.get('/skill-evidence/skills',     MANAGE_FOR.cpCareerMap, skillEvidence.mappableSkills);
/**
 * AI question drafting. Generation spends money and is limited; review never is — an admin
 * halfway through a queue of forty drafts must not be interrupted by a 429.
 */
/**
 * The assessment question bank — the approved questions, browsable and editable.
 *
 * Distinct from /question-drafts, which only ever shows what is still pending review. Once
 * a draft was approved there was no route that could reach it again, so targeting could not
 * be changed and a typo could not be fixed.
 */
router.get('/question-bank',                MANAGE_FOR.cpAssessment, questionBank.list);
router.post('/question-bank/targeting',     MANAGE_FOR.cpAssessment, questionBank.bulkTargeting);
router.post('/question-bank/active',        MANAGE_FOR.cpAssessment, questionBank.setActive);
router.post('/question-bank/:sourceId/copy', MANAGE_FOR.cpAssessment, questionBank.copy);
// Registered after the fixed paths above so 'targeting' and 'active' are never read as ids.
router.put('/question-bank/:sourceType/:sourceId',    MANAGE_FOR.cpAssessment, questionBank.update);
router.delete('/question-bank/:sourceType/:sourceId', MANAGE_FOR.cpAssessment, questionBank.remove);

router.get('/question-drafts',              MANAGE_FOR.cpAssessment, questionDrafts.list);
router.get('/question-drafts/coverage',     MANAGE_FOR.cpAssessment, questionDrafts.coverage);
router.get('/question-drafts/role-coverage', MANAGE_FOR.cpAssessment, questionDrafts.roleCoverage);
router.post('/question-drafts/generate',    MANAGE_FOR.cpAssessment, rateLimit('adminAi'), questionDrafts.generate);
// Bulk approve and manual authoring sit BEFORE the '/:id/...' routes so 'approve-bulk'
// and 'manual' are never captured as an id.
router.get('/question-drafts/audiences',      MANAGE_FOR.cpAssessment, questionDrafts.audiences);
router.post('/question-drafts/approve-bulk', MANAGE_FOR.cpAssessment, questionDrafts.approveBulk);
router.post('/question-drafts/manual',       MANAGE_FOR.cpAssessment, questionDrafts.createManual);
router.post('/question-drafts/:id/approve', MANAGE_FOR.cpAssessment, questionDrafts.approve);
router.post('/question-drafts/:id/reject',  MANAGE_FOR.cpAssessment, questionDrafts.reject);

router.get('/skill-evidence/:sourceType/:sourceId', MANAGE_FOR.cpCareerMap, skillEvidence.getItemEvidence);
router.put('/skill-evidence/:sourceType/:sourceId', MANAGE_FOR.cpCareerMap, skillEvidence.saveItemEvidence);

// ── Role skill blueprints: what each role expects. Tenant's own configuration, so
//    MANAGE rather than the SUPER_ADMIN the shared skill catalogue requires — referencing
//    a skill here grants nothing over the skill itself. ──
router.get('/role-blueprints',                   MANAGE_FOR.cpCareerMap, roleBlueprints.listBlueprints);
router.get('/role-blueprints/:roleKey',          MANAGE_FOR.cpCareerMap, roleBlueprints.getBlueprint);
router.put('/role-blueprints/:roleKey',          MANAGE_FOR.cpCareerMap, roleBlueprints.saveBlueprint);
router.post('/role-blueprints/:roleKey/publish', MANAGE_FOR.cpCareerMap, roleBlueprints.setPublished);
router.post('/role-blueprints/seed',             MANAGE_FOR.cpCareerMap, roleBlueprints.seedBlueprints);

router.get('/career-roles',            MANAGE_FOR.cpCareerMap, careerRoles.listRoles);
router.get('/career-roles/:key/usage', MANAGE_FOR.cpCareerMap, careerRoles.roleUsage);
router.post('/career-roles',           MANAGE_FOR.cpCareerMap, careerRoles.createRole);
router.put('/career-roles/:id',        MANAGE_FOR.cpCareerMap, careerRoles.updateRole);
router.delete('/career-roles/:id',     MANAGE_FOR.cpCareerMap, careerRoles.deleteRole);

router.get('/pathway-rules/vocabulary',  MANAGE_FOR.cpPathways, pathwayRules.getRuleVocabulary);
router.post('/pathway-rules/preview',    MANAGE_FOR.cpPathways, pathwayRules.previewPathwayRules);
// Two routes rather than one flag: seeing who WOULD move is a MANAGE act, actually
// moving them is a different level of trust, and separate guards say so without
// re-implementing permission resolution inside a controller.
router.post('/pathway-rules/reevaluate',       MANAGE_FOR.cpPathways,  pathwayRules.reevaluatePathways);
router.post('/pathway-rules/reevaluate/apply', REROUTE, pathwayRules.applyReevaluation);
router.post('/pathway-rules/draft',      MANAGE_FOR.cpPathways, pathwayRules.draftPathwayRules);

router.get('/funnel',                  FUNNEL, funnel.getFunnel);
router.get('/funnel/:stage',           FUNNEL, funnel.getStageMembers);
router.get('/funnel/:stage/export',    FUNNEL, funnel.exportStage);

router.get('/students',  roleGuard(['view_passport_members', 'manage_passport', 'manage_passport_members']), ctrl.listStudents);
router.get('/students/:studentId/answers', roleGuard(['view_passport_members', 'manage_passport', 'manage_passport_members']), ctrl.listStudentAnswers);
router.get('/students/:studentId/interviews', roleGuard(['view_passport_members', 'manage_passport', 'manage_passport_members']), ctrl.listStudentInterviews);
router.post('/convert',  roleGuard(['convert_passport_member']), ctrl.convertStudent);

// Member management. Create/edit/deactivate sit with manage_passport; hard delete is
// refused server-side for anyone who has paid or been assessed.
router.post('/members',                MANAGE_FOR.cpMembers, ctrl.createMember);
router.put('/members/:userId',         MANAGE_FOR.cpMembers, ctrl.updateMember);
router.post('/members/:userId/active', MANAGE_FOR.cpMembers, ctrl.setMemberActive);
/**
 * Complimentary membership. Separate from `/active` above, which controls LOGIN — these
 * are different facts and staff need both: a member can be deactivated while their
 * membership runs, or hold a grant while their login is disabled.
 */
router.post('/members/:userId/grant',    MANAGE_FOR.cpMembers, ctrl.grantMembership);
// Demo plans and demo access: super admin only (controllers/demoPlanController, demoAccessController).
router.get('/demo-plans',                     DEMO_ACCOUNTS, demoPlans.listDemoPlans);
router.get('/demo-plans/options/problems',    DEMO_ACCOUNTS, demoPlans.searchDemoProblems);
router.get('/demo-plans/options/thinking',    DEMO_ACCOUNTS, demoPlans.searchDemoThinking);
router.get('/demo-plans/options/books',       DEMO_ACCOUNTS, demoPlans.searchDemoBooks);
router.get('/demo-plans/options/tracks',      DEMO_ACCOUNTS, demoPlans.listDemoTracks);
router.post('/demo-plans',                    DEMO_ACCOUNTS, demoPlans.saveDemoPlan);
router.put('/demo-plans/:id',                 DEMO_ACCOUNTS, demoPlans.saveDemoPlan);
router.delete('/demo-plans/:id',              DEMO_ACCOUNTS, demoPlans.deleteDemoPlan);
router.get('/members/:userId/demo',           DEMO_ACCOUNTS, demoAccess.memberDemo);
router.post('/members/:userId/demo',          DEMO_ACCOUNTS, demoAccess.giveDemo);
router.delete('/members/:userId/demo',        DEMO_ACCOUNTS, demoAccess.endDemo);
router.post('/members/:userId/demo/reset',     DEMO_ACCOUNTS, demoAccess.resetMemberDemo);
router.get('/me/demo',                        MEMBER, demoAccess.myDemo);
router.post('/me/demo/year',                  MEMBER, demoAccess.switchMyDemoYear);
router.post('/me/demo/reset',                 MEMBER, demoAccess.resetMyDemo);
// Job openings for every member (controllers/jobOpeningController). Posting needs its own permission,
// not manage_passport: an opening reaches members of every institute, so only a super admin gives it.
const MANAGE_OPENINGS = roleGuard(['manage_job_openings']);
router.get('/job-openings',                   MEMBER, jobOpenings.listOpenings);
router.put('/job-openings/:id/applied',       MEMBER, jobOpenings.markApplied);
router.get('/job-openings-admin',             MANAGE_OPENINGS, jobOpenings.adminListOpenings);
router.post('/job-openings-admin',            MANAGE_OPENINGS, jobOpenings.saveOpening);
router.put('/job-openings-admin/:id',         MANAGE_OPENINGS, jobOpenings.saveOpening);
router.delete('/job-openings-admin/:id',      MANAGE_OPENINGS, jobOpenings.deleteOpening);
// The shared Thinking Lab question bank (controllers/thinkingBankController). Every institute's students are
// served from it, so publishing needs manage_thinking_bank (only a super admin gives it).
const MANAGE_THINKING_BANK = roleGuard(['manage_thinking_bank']);
// add_thinking_bank_questions: an institute's staff write DRAFTS; an approver (above) publishes them.
const WRITE_THINKING_BANK = roleGuard(['manage_thinking_bank', 'add_thinking_bank_questions']);
router.get('/thinking-bank/meta',             WRITE_THINKING_BANK, thinkingBank.meta);
router.post('/thinking-bank/generate',        WRITE_THINKING_BANK, rateLimit('adminAi'), thinkingBank.generate);
router.get('/thinking-bank/duplicates',       MANAGE_THINKING_BANK, thinkingBank.duplicates);
router.post('/thinking-bank/duplicates/remove', MANAGE_THINKING_BANK, thinkingBank.removeDuplicates);
router.get('/thinking-bank',                  WRITE_THINKING_BANK, thinkingBank.list);
router.post('/thinking-bank',                 WRITE_THINKING_BANK, thinkingBank.save);
router.get('/thinking-bank/:id',              WRITE_THINKING_BANK, thinkingBank.detail);
router.put('/thinking-bank/:id',              WRITE_THINKING_BANK, thinkingBank.save);
router.delete('/thinking-bank/:id',           MANAGE_THINKING_BANK, thinkingBank.remove);
router.delete('/members/:userId/grant',  MANAGE_FOR.cpMembers, ctrl.revokeMembership);
// Trials: limited access for a chosen student (data/trialPolicy.ts).
router.get('/trial-plans',               MANAGE_FOR.cpMembers, trials.listPlans);
router.get('/trial-plans/problems',      MANAGE_FOR.cpMembers, trials.searchProblems);
router.post('/trial-plans',              MANAGE_FOR.cpMembers, trials.createPlan);
router.put('/trial-plans/:id',           MANAGE_FOR.cpMembers, trials.updatePlan);
router.delete('/trial-plans/:id',        MANAGE_FOR.cpMembers, trials.deletePlan);
router.get('/members/:userId/trial',     MANAGE_FOR.cpMembers, trials.memberTrial);
router.post('/members/:userId/trial',    MANAGE_FOR.cpMembers, trials.startTrial);
router.delete('/members/:userId/trial',  MANAGE_FOR.cpMembers, trials.endTrial);
router.delete('/members/:userId',      MANAGE_FOR.cpMembers, ctrl.deleteMember);

// Coins — the member's balance, and the admin's dials. Earning rules are data, so
// switching an event on or changing what it pays needs no deploy.
// The leaderboard is /me/leaderboard (college and global); the old tenant-only board was removed.

// Daily tech news. The member sees only what an admin has published; the AI writes
// drafts and never publishes on its own.
// Company Questions. Rounds and categories are DATA, so an admin adds "System Design"
// without a deploy. AI-predicted rows stay flagged from generation to render.
// Company preparation (Module 15). Company readiness and eligibility are DERIVED on read
// from Skill DNA and the published company profile — nothing here writes a score, a roadmap
// or a plan, and no AI call sits on any of these paths.
// Under their own prefix rather than as `/companies/overview`, because `/companies/:slug`
// already owns that shape: a company slugged "overview" or "targets" — and slugs are derived
// from names an admin types — would silently shadow one of these.
router.get('/company-prep/overview',         MEMBER, prep.companyOverview);
router.put('/company-prep/targets',          MEMBER, prep.setTargets);

router.get('/companies',                     MEMBER, cq.listCompanies);
router.get('/companies/:slug',               MEMBER, cq.companyDetail);
router.get('/companies/:slug/readiness',     MEMBER, prep.companyReadiness);
router.get('/companies/:slug/preparation',   MEMBER, prep.companyPreparation);
router.post('/companies/:slug/contribute',   MEMBER, cq.contribute);
router.post('/companies/:slug/experience',   MEMBER, cq.submitExperience);

// Company mock test. The paper is assembled per attempt from the bank plus AI top-up,
// so there is no stored paper to leak or to share between students.
router.post('/companies/:slug/mock-test/start',   MEMBER, rateLimit('aiGenerate'), mt.startMockTest);
router.get('/companies/:slug/mock-test/history',  MEMBER, mt.mockTestHistory);
router.get('/mock-test/:id',                      MEMBER, mt.getMockTest);
router.put('/mock-test/:id/answer',               MEMBER, mt.saveAnswer);
router.post('/mock-test/:id/submit',              MEMBER, mt.submitMockTest);

router.get('/company-admin',                       MANAGE_FOR.cpContent, cq.getAdmin);
router.put('/company-admin/taxonomy',              MANAGE_FOR.cpContent, cq.saveTaxonomy);
router.post('/company-admin/companies',            MANAGE_FOR.cpContent, cq.saveCompany);
router.put('/company-admin/companies/:id',         MANAGE_FOR.cpContent, cq.saveCompany);
router.delete('/company-admin/companies/:id',      MANAGE_FOR.cpContent, cq.deleteCompany);
router.get('/company-admin/:slug/questions',       MANAGE_FOR.cpContent, cq.adminQuestions);
router.post('/company-admin/:slug/questions',      MANAGE_FOR.cpContent, cq.saveQuestions);
router.post('/company-admin/:slug/import',         MANAGE_FOR.cpContent, cq.importQuestions);
router.post('/company-admin/:slug/predict',        MANAGE_FOR.cpContent, rateLimit('adminAi'), cq.predict);
router.post('/company-admin/bulk',                 MANAGE_FOR.cpContent, cq.bulkCreate);
router.get('/company-admin/readiness',             MANAGE_FOR.cpContent, cq.readinessBoard);
router.post('/company-admin/:slug/draft-profile',  MANAGE_FOR.cpContent, rateLimit('adminAi'), cq.draftProfile);
router.put('/company-admin/:slug/verify',          MANAGE_FOR.cpContent, cq.verifyFields);
router.put('/company-admin/:slug/pattern',         MANAGE_FOR.cpContent, cq.savePattern);

// What a company expects, in canonical skills. Draft → publish, because a half-finished set
// of weights must not move every student's company readiness the moment it is typed.
// Configuration health and launch readiness. Admin-only, tenant taken from the token, and
// read-only — neither endpoint repairs anything, and the security findings report whether a
// secret is configured, never what it is.
// CareerPilot analytics. Admin-only, tenant from the token, grouped by the question an
// admin is asking rather than by collection. Every response carries its range, generation
// time and coverage — including which figures are unavailable and why.
router.get('/admin/analytics/overview',       MANAGE_FOR.cpMembers, cpanalytics.overview);
router.get('/admin/analytics/skills',         MANAGE_FOR.cpMembers, cpanalytics.skills);
router.get('/admin/analytics/progress',       MANAGE_FOR.cpMembers, cpanalytics.progress);
router.get('/admin/analytics/engagement',     MANAGE_FOR.cpMembers, cpanalytics.engagement);
router.get('/admin/analytics/economy',        MANAGE_FOR.cpMembers, cpanalytics.economy);
router.get('/admin/analytics/placement',      MANAGE_FOR.cpMembers, cpanalytics.placement);

router.get('/admin/health/configuration',     MANAGE_FOR.cpMembers, cphealth.configuration);
router.get('/admin/health/launch-readiness',  MANAGE_FOR.cpMembers, cphealth.launchReadiness);
router.get('/admin/health/data-integrity',    MANAGE_FOR.cpMembers, cphealth.dataIntegrity);

router.get('/company-admin/:slug/profiles',                 MANAGE_FOR.cpContent, cprofile.listProfiles);
router.put('/company-admin/:slug/profiles/:roleKey',        MANAGE_FOR.cpContent, cprofile.saveDraft);
router.post('/company-admin/:slug/profiles/:roleKey/publish', MANAGE_FOR.cpContent, cprofile.publish);
router.delete('/company-admin/:slug/profiles/:id',          MANAGE_FOR.cpContent, cprofile.discardDraft);
router.get('/company-admin/experiences',           MANAGE_FOR.cpContent, cq.listExperiences);
router.put('/company-admin/experiences/:id',       MANAGE_FOR.cpContent, cq.moderateExperience);
router.put('/company-admin/questions/:id',         MANAGE_FOR.cpContent, cq.updateQuestion);
router.delete('/company-admin/questions/:id',      MANAGE_FOR.cpContent, cq.deleteQuestion);

router.get('/news',                  MEMBER, news.feed);
router.get('/news/admin',            MANAGE_FOR.cpSetup, news.list);
router.post('/news/admin/draft',     MANAGE_FOR.cpSetup, news.draft);
router.post('/news/admin',           MANAGE_FOR.cpSetup, news.create);
router.put('/news/admin/:id',        MANAGE_FOR.cpSetup, news.update);
router.delete('/news/admin/:id',     MANAGE_FOR.cpSetup, news.remove);
router.get('/coins',                MEMBER, coins.myCoins);
router.post('/coins/convert',       MEMBER, rateLimit('redemption'), coins.convertMyXp);
router.get('/coins/admin',          MANAGE_FOR.cpSetup, coins.getAdmin);
router.put('/coins/admin/config',   MANAGE_FOR.cpSetup, coins.saveConfig);
router.put('/coins/admin/rules',    MANAGE_FOR.cpSetup, coins.saveRules);
router.get('/coins/admin/ledger',   MANAGE_FOR.cpSetup, coins.adminLedger);

// Admin content — Pathways + Mission pools (what the Passport admin screens edit)
router.get('/content',            MANAGE_FOR.cpContent, content.getContent);
router.put('/content',            MANAGE_FOR.cpContent, content.saveContent);
router.post('/content/reset',     MANAGE_FOR.cpContent, content.resetContent);
router.post('/content/preview',   MANAGE_FOR.cpContent, content.previewContent);

// Student
router.get('/me',        MEMBER, ctrl.getMyStatus);
router.get('/me/profile', MEMBER, ctrl.getMyProfile);
router.put('/me/profile', MEMBER, ctrl.updateMyProfile);
// Career context — who this student is academically and career-wise, normalized. Both
// act on the caller only; the student id comes from the token, never from the request.
router.get('/me/context', MEMBER, careerContext.getMyCareerContext);
router.put('/me/context', MEMBER, careerContext.updateMyCareerContext);
router.get('/me/career-tracks', MEMBER, careerTrackAdmin.myTracks);
router.put('/me/career-track',  MEMBER, careerTrackAdmin.pickMyTrack);
router.post('/set-password', MEMBER, ctrl.setPassword);

// Membership activation (₹499, reuses the Razorpay rail)
router.post('/membership/order',  MEMBER, rateLimit('payment'), ctrl.createMembershipOrder);
/* Test-mode checkout. Refuses unless this tenant's CareerPilot config is in test mode, and
   only ever settles a provider:'test' row of its own — see completeTestMembership. */
router.post('/membership/test-complete', MEMBER, rateLimit('payment'), ctrl.completeTestMembership);
router.post('/membership/verify', MEMBER, ctrl.verifyMembership);

// Gamified member dashboard — one call for the whole home screen
// Backfill for members who joined before staging existed.
router.get('/career-profile', MEMBER, ctrl.getCareerProfileStatus);
router.post('/career-profile', MEMBER, ctrl.setCareerProfile);

router.get('/dashboard', MEMBER, dashboard.getDashboard);

// Daily missions (gated behind the daily_missions entitlement)
router.get('/missions/today',      MEMBER, missions.getToday);
router.post('/missions/complete',  MEMBER, missions.completeMission);

// Full 90-day roadmap (roadmap_full; free users get the 7-day preview)
router.get('/roadmap', MEMBER, roadmap.getRoadmap);

// Practice Lab — coding / SQL / MCQ (practice entitlement)
router.get('/practice',              MEMBER, practice.list);
router.get('/practice/:id',          MEMBER, practice.get);
router.post('/practice/:id/run',     MEMBER, practice.run);
router.post('/practice/:id/submit',  MEMBER, practice.submit);
// Rate-limited with the other AI spend: a hint button is one click and costs a call.
router.post('/practice/:id/ai-hint', MEMBER, rateLimit('aiGenerate'), practice.aiHint);

// AI Mock Interviews (mock_interview entitlement)
router.get('/interview',              MEMBER, interview.list);
router.post('/interview/start',       MEMBER, rateLimit('aiInterview'), interview.start);
router.get('/interview/:id',          MEMBER, interview.get);
router.post('/interview/:id/turn',    MEMBER, rateLimit('aiInterview'), interview.turn);
router.post('/interview/speak',       MEMBER, interview.speak);
router.post('/interview/:id/finish',  MEMBER, interview.finish);
// The recording is an extra on top of an already-graded session, so it is its own call:
// a failed upload must never cost the member the interview they just sat.
router.post('/interview/:id/recording', MEMBER, recordingUpload.single('recording'), interview.uploadRecording);
router.get('/interview/:id/recording',  MEMBER, interview.playRecording);

// Resume Center (resume entitlement)
router.get('/resume',            MEMBER, resume.get);
router.put('/resume',            MEMBER, resume.save);
// Import an existing CV. Stored briefly, parsed, then deleted by the controller — the
// text is the point, the file is not.
router.post('/resume/import',    MEMBER, rateLimit('aiGenerate'), resumeUpload.single('file'), resume.importResume);
router.post('/resume/score',     MEMBER, resume.score);
router.post('/resume/improve',   MEMBER, resume.improve);

/**
 * The legacy Career Readiness questionnaire — RETIRED.
 *
 * Six categories, a Career Score and a recommended pathway, taken free by anyone. It was the
 * top of a Meta-ads funnel: a visitor got a result, and the result sold the upgrade. That
 * funnel is not being run — the product is sold to colleges — so the only thing it still did
 * was produce a SECOND measurement that disagreed with the first.
 *
 * It measured six categories; the personalised assessment measures skills. Both wrote
 * careerScore and level onto the same passport fields, and memberAssessmentStateService
 * preferred the questionnaire whenever one existed — so a member who had sat both was
 * reported on the weaker instrument.
 *
 * `submit` is gone, so no new attempts can be created. `get` and `result` are gone with it:
 * a paper nobody can submit is not worth serving. Every read of PassportAttempt elsewhere
 * already falls through to Skill DNA when none is found, which is now always.
 *
 * The controller, the model and the admin bank screens are deliberately left in place. There
 * are no attempts left in the database and nothing can make more, so they are inert — and
 * removing thirty-one references across ten files is a separate change that should be made
 * against a product nobody is mid-funnel on, not folded into this one.
 */
// router.get('/assessment',        MEMBER, assess.getAssessment);
// router.post('/assessment/submit', MEMBER, assess.submitAssessment);
// router.get('/assessment/result', MEMBER, assess.getResult);

// Assessment — admin bank management
// Career-stage tagging. Admin-only: it decides which students see which content.
router.get('/staging', MANAGE_FOR.cpContent, staging.getStaging);
router.put('/staging', MANAGE_FOR.cpContent, staging.setStaging);

router.get('/assessment/paper-design', MANAGE_FOR.cpAssessment, assess.getPaperDesign);
router.put('/assessment/categories',   MANAGE_CATEGORIES, assess.saveCategories);
router.get('/assessment/admin',  MANAGE_FOR.cpAssessment, assess.getAssessmentAdmin);
router.put('/assessment/admin',  MANAGE_FOR.cpAssessment, assess.saveAssessment);
router.post('/assessment/reset', MANAGE_FOR.cpAssessment, assess.resetAssessment);

export default router;
