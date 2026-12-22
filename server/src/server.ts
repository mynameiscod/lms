import { startMetaRecoveryScheduler } from './jobs/metaRecoveryCron';
import dotenv from 'dotenv';
dotenv.config();

// Before any import below can register a listener, open a socket or schedule a timer:
// an uncaught error from a background job used to kill the whole platform mid-exam.
import { installCrashGuard, markServing } from './config/crashGuard';
installCrashGuard();

import app from './app';
import http from 'http';
import cluster from 'cluster';
import { Server as SocketIOServer } from 'socket.io';
import connectDB from './config/database';
import { assertMcpReady } from './mcp/bootstrap';
import { attachDbMonitoring, startMonitoring, recordRelease } from './services/supportMonitoring';
import { startSupportRetentionScheduler } from './services/supportRetention';
import { registerSupportEmail } from './services/supportEmailChannel';
import { assertSecretsPresent } from './config/secrets';
import { initSettings } from './services/settingsService';
import { initPlatformOwner } from './services/platformOwner';
import { registerAdaptiveHandlers } from './services/adaptiveCurriculumEvents';
import { syncAllActiveSheets } from './services/googleSheetSyncService';
import { fireFollowUpReminders, CRON_INTERVAL_MS } from './jobs/followUpCron';
import { startDailySummaryScheduler } from './jobs/dailySummaryCron';
import { startSlaCronScheduler } from './jobs/slaCron';
import { startAICallWorker, stopAICallWorker } from './workers/aiCallWorker';
import { startArchiveQuizScheduler } from './jobs/archiveQuizCron';
import { startDueReminderScheduler } from './jobs/dueReminderCron';
import { startReferralScheduler } from './services/referralService';
import { startIncentiveScheduler } from './services/incentiveService';
import { startCollegeCampaignScheduler } from './services/collegeCampaignService';
import { startSalesTeamScheduler } from './services/salesTeamService';
import { registerUserSocket } from './realtime/userSocket';
import { startAssessmentMissedSweep } from './jobs/assessmentMissedSweepCron';
import { startRecordingAlertScheduler } from './jobs/recordingAlertCron';
import { startBunnyStatusScheduler } from './jobs/bunnyStatusCron';
import { startSalesCallSweepScheduler } from './jobs/salesCallSweepCron';
import { startPracticePassScheduler } from './jobs/practicePassCron';
import { startWeeklyReportScheduler } from './jobs/weeklyReportCron';
import { startInactivityScheduler } from './jobs/inactivityCron';
import { startHrLetterScheduler } from './jobs/hrLetterCron';
import { startInterviewHubScheduler } from './jobs/interviewHubCron';
import { startInterviewReminderScheduler } from './jobs/interviewReminderCron';
import { startDemoBookingScheduler } from './jobs/demoBookingCron';
import { startLiveClassReminderScheduler } from './jobs/liveClassReminderCron';
import { startBattleReminderScheduler } from './jobs/battleReminderCron';
import { startPlacementReminderScheduler } from './jobs/placementReminderCron';
import { startHackathonExamScheduler } from './jobs/hackathonExamCron';
import { startCommunicationReminderScheduler } from './jobs/communicationReminderCron';
import { startInterviewRecordingRetentionScheduler } from './jobs/interviewRecordingRetentionCron';
import { startPartnerOutreachScheduler } from './jobs/partnerOutreachCron';
import { startPartnerRetentionScheduler } from './jobs/partnerRetentionCron';
import { startPartnerReplyScheduler } from './jobs/partnerReplyCron';
import { registerWaChatSocket } from './realtime/whatsAppChatRealtime';
import { registerSocketAuth, socketUser, mayJoinTenant, mayJoinStaff, mayHostLiveClass } from './realtime/socketAuth';
import { startOutperoForwardScheduler } from './jobs/outperoForwardCron';
import { startCallyzerScheduler } from './jobs/callyzerCron';
import { startMetaCrmScheduler } from './jobs/metaCrmCron';
import { startLeadAutomationScheduler } from './jobs/leadAutomationCron';
import { startWorkflowScheduler } from './jobs/workflowCron';
import { startWebsiteRollups } from './services/websiteTracking/rollup';
import { setLeadLiveIO } from './services/leadLiveBus';
import { startCompanyExpenseScheduler } from './jobs/companyExpenseCron';

const PORT = process.env.PORT || 5000;
console.log(`🚀 Starting server with NODE_ENV=${process.env.NODE_ENV}, PORT=${PORT}`);

/**
 * Which process owns the background schedulers. Single-process mode: this one. Cluster
 * mode: worker 1 only, so cron work happens once rather than once per core.
 */
const IS_JOB_RUNNER = !cluster.isWorker || cluster.worker?.id === 1;

const startServer = async () => {
  try {
    /**
     * Refuse to start without a signing key.
     *
     * Before anything binds a port or opens a connection: a process that boots without
     * JWT_SECRET used to fall back to a literal published in this repository, and every
     * token it then accepted was forgeable. Failing here makes that a deploy that visibly
     * did not start rather than one that quietly started insecure.
     */
    assertSecretsPresent();

    console.log('📡 Attempting to connect to MongoDB...');
    // Connect to database
    await connectDB();
    await assertMcpReady();
    console.log('✅ MongoDB connection successful');
    // Help & Support monitoring: record this release, watch the database, flush every 15 s.
    attachDbMonitoring();
    startMonitoring();
    void recordRelease();
    // Support notices by e-mail, only when SUPPORT_EMAIL_NOTIFICATIONS=true.
    registerSupportEmail();

    // Load admin-managed configuration from DB (keys/models set in the UI).
    await initSettings();
    // Which institute may use the platform's payment/WhatsApp credentials (every other uses its own).
    await initPlatformOwner();

    /**
     * Connect the adaptive planner to the events that concern it.
     *
     * Idempotent, and cheap: it registers in-process listeners and touches nothing. Without it
     * every publish is a no-op and plans quietly stop reacting to anything — which looks exactly
     * like a working system, so it is wired at start-up rather than lazily.
     */
    registerAdaptiveHandlers();

    console.log('📦 Creating HTTP server with Socket.io...');
    // Create HTTP server with Socket.io
    const httpServer = http.createServer(app);
    const io = new SocketIOServer(httpServer, {
      cors: {
        origin: true,  // Allow all origins — every socket is identified from its JWT (realtime/socketAuth)
        methods: ['GET', 'POST'],
        credentials: true
      }
    });

    // Identify every socket from its JWT before any handler runs — rooms are joined on that, not on the client's word.
    registerSocketAuth(io);

    // Store io instance in app for access in controllers
    app.set('io', io);
    setLeadLiveIO(io); // Live leads dashboard: lead changes → staff room (services/leadLiveBus)
    // WhatsApp chat live updates — its own authenticated room (see realtime/whatsAppChatRealtime).
    registerWaChatSocket(io);
    registerUserSocket(io);

    console.log('🔌 Setting up WebSocket handlers...');

    // ── Live Classroom session state (in-memory, single instance) ──
    interface LiveParticipant {
      socketId: string;
      userId: string;
      name: string;
      initials: string;
      role: 'host' | 'speaker' | 'viewer';
      audioEnabled: boolean;
      videoEnabled: boolean;
    }
    interface LiveSession {
      tenantId: string;
      hostSocketId: string;
      participants: Map<string, LiveParticipant>;
      chatEnabled: boolean;
      recordingState: 'recording' | 'paused' | 'stopped';
      createdAt: number;
    }
    const liveSessions = new Map<string, LiveSession>();
    // Signalling may only be relayed between two participants of the same session.
    const inSameSession = (sessionId: string, from: string, to: string) => {
      const sess = liveSessions.get(sessionId);
      return !!sess && sess.participants.has(from) && sess.participants.has(to);
    };

    // WebSocket connection handlers
    io.on('connection', (socket) => {
      console.log(`✅ Client connected: ${socket.id}`);

      // Join tenant-specific room for real-time updates — own institute only
      socket.on('join_tenant', (tenantId: string) => {
        if (!mayJoinTenant(socketUser(socket), String(tenantId || ''))) return;
        socket.join(`tenant_${tenantId}`);
      });

      // Join staff-only room (hot lead alerts, follow-ups, SLA) — never students
      socket.on('join_staff', (tenantId: string) => {
        if (!mayJoinStaff(socketUser(socket), String(tenantId || ''))) return;
        socket.join(`staff_${tenantId}`);
      });

      // Join course-specific room
      socket.on('join_course', (courseId: string) => {
        if (!socketUser(socket) || !/^[a-f0-9]{24}$/i.test(String(courseId || ''))) return;
        socket.join(`course_${courseId}`);
      });

      // ── Live Classroom signaling ──

      socket.on('live_class:join', async ({ sessionId, initials, role }: {
        sessionId: string; userId?: string; name?: string; initials?: string; role: 'host' | 'viewer';
      }) => {
        // Who joins is the verified login, not what the browser says; hosting needs host rights.
        const me = socketUser(socket);
        if (!sessionId || !me) return;
        const name = me.name;
        const userId = me.id;
        if (role === 'host' && !(await mayHostLiveClass(me))) {
          socket.emit('live_class:error', { message: 'Only an instructor or admin can host this session.' });
          return;
        }
        const existing = liveSessions.get(sessionId);
        if (existing && me.role !== 'SUPER_ADMIN' && existing.tenantId !== me.tenantId) {
          socket.emit('live_class:error', { message: 'Session not found. Ask the host to start the session first.' });
          return;
        }

        if (role === 'host') {
          // Create session (or reclaim if host reconnects)
          if (!liveSessions.has(sessionId)) {
            liveSessions.set(sessionId, {
              tenantId: me.tenantId,
              hostSocketId: socket.id,
              participants: new Map(),
              chatEnabled: true,
              recordingState: 'recording',
              createdAt: Date.now(),
            });
          } else {
            liveSessions.get(sessionId)!.hostSocketId = socket.id;
          }
        }

        const session = liveSessions.get(sessionId);
        if (!session) {
          socket.emit('live_class:error', { message: 'Session not found. Ask the host to start the session first.' });
          return;
        }

        const participant: LiveParticipant = {
          socketId: socket.id,
          userId,
          name: name.trim().substring(0, 60),
          initials: (initials || name.substring(0, 2)).toUpperCase().substring(0, 2),
          role: role === 'host' ? 'host' : 'viewer',
          audioEnabled: false,
          videoEnabled: false,
        };

        session.participants.set(socket.id, participant);
        socket.join(`live_${sessionId}`);
        console.log(`🎓 ${userId} (${participant.role}) joined live session ${sessionId}`);

        // Send current state to the new joiner
        socket.emit('live_class:participant_list', {
          participants: Array.from(session.participants.values()),
          chatEnabled: session.chatEnabled,
          recordingState: session.recordingState,
          hostSocketId: session.hostSocketId,
        });

        // Notify everyone else in the room
        socket.to(`live_${sessionId}`).emit('live_class:participant_joined', participant);
      });

      socket.on('live_class:leave', ({ sessionId }: { sessionId: string }) => {
        const session = liveSessions.get(sessionId);
        if (!session) return;
        session.participants.delete(socket.id);
        socket.leave(`live_${sessionId}`);
        socket.to(`live_${sessionId}`).emit('live_class:participant_left', { socketId: socket.id });
        if (session.participants.size === 0) liveSessions.delete(sessionId);
      });

      // WebRTC signaling — relay between peers
      socket.on('live_class:offer', ({ sessionId, to, sdp }: { sessionId: string; to: string; sdp: object }) => {
        if (inSameSession(sessionId, socket.id, to)) {
          io.to(to).emit('live_class:offer', { from: socket.id, sdp });
        }
      });

      socket.on('live_class:answer', ({ sessionId, to, sdp }: { sessionId: string; to: string; sdp: object }) => {
        if (inSameSession(sessionId, socket.id, to)) {
          io.to(to).emit('live_class:answer', { from: socket.id, sdp });
        }
      });

      socket.on('live_class:ice', ({ sessionId, to, candidate }: { sessionId: string; to: string; candidate: object }) => {
        if (inSameSession(sessionId, socket.id, to)) {
          io.to(to).emit('live_class:ice', { from: socket.id, candidate });
        }
      });

      // Chat
      socket.on('live_class:chat', ({ sessionId, text }: { sessionId: string; text: string }) => {
        const session = liveSessions.get(sessionId);
        if (!session || !session.chatEnabled) return;
        const participant = session.participants.get(socket.id);
        if (!participant) return;
        const message = {
          id: `${Date.now()}_${socket.id.slice(-4)}`,
          senderId: participant.userId,
          senderName: participant.name,
          initials: participant.initials,
          role: participant.role,
          text: (text || '').trim().substring(0, 500),
          timestamp: Date.now(),
        };
        io.to(`live_${sessionId}`).emit('live_class:chat', message);
      });

      // Participant updates (mic/video toggle)
      socket.on('live_class:update', ({ sessionId, audioEnabled, videoEnabled }: {
        sessionId: string; audioEnabled: boolean; videoEnabled: boolean;
      }) => {
        const session = liveSessions.get(sessionId);
        if (!session) return;
        const p = session.participants.get(socket.id);
        if (!p) return;
        p.audioEnabled = !!audioEnabled;
        p.videoEnabled = !!videoEnabled;
        socket.to(`live_${sessionId}`).emit('live_class:participant_updated', {
          socketId: socket.id, audioEnabled: p.audioEnabled, videoEnabled: p.videoEnabled,
        });
      });

      // Host actions (mute/promote/remove/chat toggle/recording state)
      socket.on('live_class:host_action', ({ sessionId, action, targetSocketId, value }: {
        sessionId: string;
        action: 'mute' | 'unmute' | 'promote' | 'remove' | 'chat_toggle' | 'recording_state';
        targetSocketId?: string;
        value?: any;
      }) => {
        const session = liveSessions.get(sessionId);
        if (!session || session.hostSocketId !== socket.id) return;

        if (action === 'chat_toggle') {
          session.chatEnabled = !!value;
        } else if (action === 'recording_state') {
          session.recordingState = value;
        } else if (action === 'promote' && targetSocketId) {
          const p = session.participants.get(targetSocketId);
          if (p) p.role = value === 'speaker' ? 'speaker' : 'viewer';
        } else if (action === 'remove' && targetSocketId) {
          session.participants.delete(targetSocketId);
          io.to(targetSocketId).emit('live_class:removed');
        } else if ((action === 'mute' || action === 'unmute') && targetSocketId) {
          const p = session.participants.get(targetSocketId);
          if (p) p.audioEnabled = action === 'unmute';
        }

        io.to(`live_${sessionId}`).emit('live_class:host_action', {
          action,
          targetSocketId,
          value,
          participants: Array.from(session.participants.values()),
          chatEnabled: session.chatEnabled,
          recordingState: session.recordingState,
        });
      });

      // Handle disconnection
      socket.on('disconnect', () => {
        console.log(`❌ Client disconnected: ${socket.id}`);
        // Clean up any live sessions this socket was part of
        liveSessions.forEach((session, sessionId) => {
          if (session.participants.has(socket.id)) {
            session.participants.delete(socket.id);
            io.to(`live_${sessionId}`).emit('live_class:participant_left', { socketId: socket.id });
            if (session.participants.size === 0) liveSessions.delete(sessionId);
          }
        });
      });
    });

    // ── Background jobs ────────────────────────────────────────────────────────
    // Exactly ONE process may run these. Under clustering every worker executes this
    // file, so an ungated block would mean 8 copies of every reminder scheduler — and
    // students receiving each reminder email eight times.
    if (!IS_JOB_RUNNER) {
      console.log(`⏭️  worker ${process.pid}: schedulers skipped (job runner is another worker)`);
    } else {

    startMetaRecoveryScheduler();
    startLeadAutomationScheduler(io);
    startWorkflowScheduler();
    startWebsiteRollups(); // website visitor tracking: popular-clicks roll-up every 15 min
    // Leads whose course is only in a raw form answer get it as their course interest (idempotent).
    setTimeout(() => {
      import('./utils/leadCourse').then((m) => m.backfillCourseInterest())
        .then((n) => { if (n) console.log(`📚 Course interest filled from form answers on ${n} leads`); })
        .catch((e) => console.error('[lead-course] backfill failed', e?.message));
    }, 60_000);
    // "Today's leads" lists sort by the latest enquiry: older leads get the date once (idempotent).
    setTimeout(() => {
      import('./services/leadReEnquiryService').then((m) => m.backfillLastEnquiryAt())
        .then((n) => { if (n) console.log(`🔁 Latest enquiry date set on ${n} leads`); })
        .catch((e) => console.error('[lead-enquiry] backfill failed', e?.message));
    }, 45_000);
    // Start Google Sheets sync cron (runs every 5 minutes)
    const GSHEET_SYNC_INTERVAL = 5 * 60 * 1000; // 5 minutes
    setInterval(async () => {
      try {
        await syncAllActiveSheets();
      } catch (err) {
        console.error('[GSHEET-CRON] Sync error:', err);
      }
    }, GSHEET_SYNC_INTERVAL);
    console.log(`📊 Google Sheets sync scheduled every ${GSHEET_SYNC_INTERVAL / 60000} minutes`);

    // Google Sheets Sync (students → Google Sheets for drives): every 5 minutes, each sync on its own interval.
    let sheetSyncBusy = false;
    setInterval(async () => {
      if (sheetSyncBusy) return;
      sheetSyncBusy = true;
      try {
        const m = await import('./services/sheetSync/sheetSyncService');
        const n = await m.runDueSyncs();
        if (n) console.log(`📗 Google Sheets Sync: ${n} sheet${n === 1 ? '' : 's'} updated`);
      } catch (err: any) {
        console.error('[sheet-sync] scheduler error:', err?.message);
      } finally { sheetSyncBusy = false; }
    }, 5 * 60 * 1000);

    // Start follow-up reminder cron (runs every 5 minutes)
    setInterval(async () => {
      try {
        await fireFollowUpReminders(io);
      } catch (err) {
        console.error('[FOLLOWUP-CRON] Error:', err);
      }
    }, CRON_INTERVAL_MS);
    // Fire once immediately after startup to catch anything missed during downtime
    setTimeout(() => fireFollowUpReminders(io).catch(console.error), 10_000);
    console.log(`🔔 Follow-up reminder cron scheduled every ${CRON_INTERVAL_MS / 60000} minutes`);

    // Start daily summary email scheduler (fires at 8:00 PM)
    startDailySummaryScheduler();

    // Start SLA breach checker (runs every 30 minutes)
    startSlaCronScheduler(io);

    // Start AI Voice Call worker (BullMQ)
    startAICallWorker();
    console.log('🤖 AI Call Worker started');

    // Start quiz auto-archive scheduler
    startArchiveQuizScheduler();
    startAssessmentMissedSweep();

    // Start learning-plan due-date reminder scheduler (in-app, daily)
    startDueReminderScheduler();

    // LMS Refer & Earn: fee paid in full → hold → earned (hourly)
    startReferralScheduler();

    // Sales incentives: enrolled leads → admissions, fee checks, hold → confirmed (every 15 min)
    startIncentiveScheduler();

    // College Data: scheduled WhatsApp sends, first batch / daily limit (every minute)
    startCollegeCampaignScheduler();

    // Sales Teams: lead-assigned alerts (every minute), daily reports at 9 PM IST
    startSalesTeamScheduler();

    // Start stale class-recording alert scheduler (in-app, every 10 min)
    startRecordingAlertScheduler();

    // Bunny videos: mirror encode status (failed vs processing) for every institute (every 10 min)
    startBunnyStatusScheduler();

    // Sales call recordings stuck mid-analysis (server restart, AI credits): re-run them (every 5 min)
    startSalesCallSweepScheduler();

    // The old speaking module's daily reminder is off (2026-11-28): the AI Communication Lab replaced it, and
    // its pages are off the menu, so students were reminded about a page they could not reach.
    // Lab tracks: a day may hold several questions — drop the old one-per-day index (idempotent).
    void import('./models/LabTrack').then(m => m.ensureLabTrackItemIndexes());
    startPracticePassScheduler(); // Daily Practice Pass: hourly standings + 7 PM reminders
    startWeeklyReportScheduler(); // Weekly reports: automatic Monday 8 AM send for institutes that switched it on
    startInactivityScheduler(); // Student Rules: daily inactivity WhatsApps (student → trainer → parent)
    startHrLetterScheduler(); // HR letters: appointment letter on the joining date, offer reminders
    startInterviewHubScheduler(); // Interview Hub: email a reminder 2 days after an unanswered invite

    // Start AI-interview start-reminder scheduler (in-app, 30m lead, every 5 min)
    startInterviewReminderScheduler();

    // Start live-class "starts soon" reminder scheduler (in-app + email, 20m lead)
    startLiveClassReminderScheduler();

    // CRM: Book a demo — reminders (1 day / 1 hour) and attendance after a room slot ends (every 2 min)
    startDemoBookingScheduler();

    // Start Tech Battle reminder scheduler (email link at 24h / 1h / live, every 2 min)
    startBattleReminderScheduler();
    startHackathonExamScheduler();
    // Placement Program interview reminders (WhatsApp 24h / 1h before, every 2 min)
    startPlacementReminderScheduler();

    // Start communication-lab daily streak-nudge scheduler (in-app, once/day)
    startCommunicationReminderScheduler();
    startInterviewRecordingRetentionScheduler();

    // Start placement-partner outreach sender (cap + gap enforced in service)
    startPartnerOutreachScheduler();

    // Start placement-partner retention reminders (guarantee + quarterly check-in)
    startPartnerRetentionScheduler();

    // Start placement-partner reply poller (IMAP → auto-stop sequence on reply)
    startPartnerReplyScheduler();

    // Send leads queued for Outpero (bulk sends, retries)
    startOutperoForwardScheduler();
    // Pull counsellors' phone calls + recordings from Callyzer
    startCallyzerScheduler();
    startMetaCrmScheduler();

    // Add each month's recurring company costs (rent, subscriptions)
    startCompanyExpenseScheduler();

    // Help & Support: delete chats and attachments past the retention the organisation set (if any).
    startSupportRetentionScheduler();

    } // ── end background jobs (single process only) ─────────────────────────────

    console.log(`⏳ Starting HTTP server on port ${PORT}...`);
    // Start server
    httpServer.listen(PORT, () => {
      // From here on an uncaught exception must not end the process by default:
      // candidates are connected and a restart costs them their session.
      markServing();
      console.log(`✅ Server is running on http://localhost:${PORT}`);
      console.log(`✅ WebSocket is ready`);
      console.log(`📚 Health check: http://localhost:${PORT}/api/health`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

/**
 * Multi-core mode. CURRENTLY DISABLED, and the process refuses to start if you ask for it.
 *
 * Node runs one thread, so this process uses ONE core no matter how many the machine has.
 * `WEB_CONCURRENCY=8` would fork eight workers sharing port 5000.
 *
 * ── WHY IT IS REFUSED RATHER THAN JUST DEFAULTED OFF ──────────────────────────────────────
 *
 * The comment that used to live here said "enable it for a battle; leave it off otherwise".
 * That is the most dangerous possible advice, because a battle is exactly when the four
 * things below do maximum damage, and three of them fail SILENTLY. Somebody following that
 * instruction an hour before an event would get a platform that looks fine and is not.
 *
 * FOUR pieces of per-process state break under clustering. The repo previously recorded only
 * the first, which understated the problem:
 *
 *  1. SOCKET.IO HAS NO REDIS ADAPTER. A message emitted by one worker never reaches clients
 *     connected to another. Notifications and live classes stop working across workers.
 *
 *  2. THE EXECUTION CONCURRENCY CAP IS PER PROCESS (services/executionQueue.ts). The heavy
 *     pool is capped at CODE_EXEC_CONCURRENCY, default 2 -- per worker. Four workers means
 *     EIGHT concurrent Java compilations against a four-core sandbox. That cap is not a
 *     guess: it was measured, and at a cap of 4 twenty concurrent Java runs produced zero
 *     correct results. Clustering silently doubles or quadruples the one limit that exists
 *     to stop a compile storm. This is the worst of the four and the least obvious.
 *
 *  3. THE SETTINGS CACHE IS PER PROCESS (services/settingsService.ts). set() updates only
 *     the worker that served the request, and there is no invalidation path. An admin
 *     changing the sandbox URL updates one worker of four; the rest keep calling the old
 *     host until restart.
 *
 *  4. LIVE-CLASSROOM STATE IS PER PROCESS (`liveSessions` inside startServer). With no
 *     adapter a viewer on another worker gets a visible "Session not found". WITH an
 *     adapter it is worse: the join succeeds and the participant list silently shows only
 *     the people who happen to share that worker.
 *
 *     Same shape, added later: bulkSendJobs.ts keeps its progress and its one-send-per-exam
 *     guard in memory, so two admins on two workers could start overlapping sends.
 *
 * ── AND WHETHER IT IS EVEN WORTH BUILDING ─────────────────────────────────────────────────
 *
 * Probably not yet. Node was never the constraint on 22 September: the outage was static
 * files served through Node at 5 KB/s, whole-document Mongo writes, proctoring chunk floods
 * and Piston compile storms. All four are fixed, and this process now idles at ~0.2% CPU.
 * Fix the four items above when a load test shows CPU is actually the ceiling -- not before.
 */
const WEB_CONCURRENCY = Math.max(0, Number(process.env.WEB_CONCURRENCY) || 0);

if (WEB_CONCURRENCY > 1) {
  /*
   * Refuse, loudly, rather than start a platform that is subtly wrong.
   *
   * A failed boot is caught by the deploy's health check while the old slot is still serving
   * traffic. A successful boot with a split execution cap and a partial participant list is
   * discovered by candidates, during an event.
   */
  console.error([
    '',
    `❌ WEB_CONCURRENCY=${WEB_CONCURRENCY} was set, and clustering is NOT SAFE in this build.`,
    '',
    '   Four pieces of state are per-process and would break or silently mislead:',
    '     1. socket.io has no Redis adapter      — cross-worker messages are lost',
    '     2. executionQueue cap is per worker    — N workers = N × the measured safe limit',
    '     3. settingsService cache is per worker — a settings change reaches one worker',
    '     4. liveSessions / bulkSendJobs in memory — partial rosters, duplicate sends',
    '',
    '   See the comment above this check in server.ts for the detail and the measurements.',
    '   Unset WEB_CONCURRENCY (or set it to 1) to start.',
    '',
  ].join('\n'));
  process.exit(1);
}

startServer();

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('[SERVER] SIGTERM received — stopping AI call worker...');
  await stopAICallWorker().catch(console.error);
  process.exit(0);
});
process.on('SIGINT', async () => {
  console.log('[SERVER] SIGINT received — stopping AI call worker...');
  await stopAICallWorker().catch(console.error);
  process.exit(0);
});