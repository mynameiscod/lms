import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

/**
 * Rate limiting for the endpoints where a retry costs real money.
 *
 * WHY IN-MEMORY, AND NO NEW DEPENDENCY. This deployment runs ONE active server process at a
 * time — blue/green, with the idle slot serving nothing — so a per-process counter is a
 * per-deployment counter. `express-rate-limit` plus a Redis store would buy correctness
 * across instances we do not run, and a dependency that must then be kept patched. If the
 * product is ever scaled out horizontally this needs a shared store, and the note in
 * `RateLimitPolicy` says so rather than leaving it to be discovered.
 *
 * WHAT IT IS FOR, AND WHAT IT IS NOT. This bounds ABUSE — a script hammering resume
 * analysis, a bored member restarting interviews, somebody enumerating OTPs. It is not what
 * stops a double-clicked button from doing the work twice: that is the job of the state
 * guards and idempotency keys the modules already have, and a rate limiter is a poor
 * substitute because it would refuse the second click rather than returning the first
 * click's result.
 *
 * ORDINARY READS ARE NOT LIMITED. A dashboard that 429s under normal use is a worse outage
 * than the spend it was protecting.
 */

export interface RateLimitPolicy {
  /** Requests allowed inside the window. */
  max: number;
  windowMs: number;
  /** What the caller is told. Written for the person, not the log. */
  message: string;
  /**
   * Who to count, when the address is the wrong answer.
   *
   * The address is a poor identity for public endpoints: a college computer lab is one
   * public IP, so counting sign-ups per address means the sixth student of the day is told
   * to come back in an hour because five classmates registered before them. Where the
   * request itself names the subject — a mobile number being verified, a signup token —
   * count THAT, and the limit falls on the person actually repeating themselves.
   *
   * Returning null falls back to user-then-address, so a malformed request is still bounded.
   */
  keyBy?: (req: Request) => string | null;
}

/** Last ten digits, which is how an Indian mobile is identified however it was typed. */
const mobileSubject = (raw: unknown): string | null => {
  const d = String(raw ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `mob:${d}` : null;
};

/**
 * Every policy in one place, so the limits can be read and reasoned about together rather
 * than discovered one route at a time.
 *
 * The numbers are deliberately generous. A member who genuinely wants three mock interviews
 * this hour should get them; the limit exists for the case that wants three hundred.
 */
export const POLICIES = {
  /**
   * Account creation, counted PER MOBILE NUMBER.
   *
   * What this is defending is the WhatsApp bill and duplicate identities, and both of those
   * are properties of the number, not of the address it was typed from. Counting per number
   * lets a whole lecture hall register at once — the case that was broken — while still
   * stopping one number being pushed through the funnel over and over.
   *
   * Ten in fifteen minutes, not five in an hour: a person correcting a typo, being told
   * their number is already registered, and trying again should never meet this, and if
   * they somehow do the wait is a coffee rather than an afternoon.
   */
  signup: {
    max: 10, windowMs: 15 * 60_000,
    keyBy: req => mobileSubject((req.body || {}).mobile),
    message: 'Too many sign-up attempts for this mobile number.',
  },
  /**
   * A backstop on the address, sized for a shared connection rather than a person.
   *
   * The per-number limit above is the real control; this only exists so a script cannot
   * walk a list of numbers from one machine. A college NAT will not reach it.
   */
  signupBurst: {
    max: 100, windowMs: 60 * 60_000,
    message: 'Too many sign-up attempts from this network.',
  },
  /**
   * Each send costs a WhatsApp message; each verify is a guess at a 6-digit code.
   *
   * Counted per signup token — the thing being verified — so guessing at one account's code
   * cannot lock everyone else on the same network out of theirs.
   */
  otp: {
    max: 15, windowMs: 30 * 60_000,
    keyBy: req => {
      const b = req.body || {};
      const t = String(b.token ?? '').trim();
      if (t) return `tok:${t}`;
      return mobileSubject(b.mobile ?? b.identifier ?? b.email);
    },
    message: 'Too many code requests for this account.',
  },
  /**
   * Website course-page OTP. Each send costs a WhatsApp message, so it is counted per mobile
   * number (a lecture hall shares one address); the verify is counted per request, being the
   * guess at a 6-digit code. The IP policy below is only the backstop against a script walking
   * a list of numbers.
   */
  websiteOtpSend: {
    max: 8, windowMs: 30 * 60_000,
    keyBy: req => mobileSubject((req.body || {}).phone ?? (req.body || {}).mobile),
    message: 'Too many code requests for this number. Please try again later.',
  },
  websiteOtpVerify: {
    max: 15, windowMs: 30 * 60_000,
    keyBy: req => { const t = String((req.body || {}).requestId ?? '').trim(); return t ? `req:${t}` : null; },
    message: 'Too many attempts. Please request a new code.',
  },
  /** The website's read-only next-batch call: every page view may ask (browsers cache 60 s). */
  websiteRead: {
    max: 600, windowMs: 10 * 60_000,
    message: 'Too many requests from this network. Please try again later.',
  },
  /** Website "Join our team" and "Hire from us": every try counts, 5 an hour per address, per form. */
  websiteJobApply: {
    max: 5, windowMs: 60 * 60_000,
    message: 'Please try again in a few minutes.',
  },
  websiteHireRequest: {
    max: 5, windowMs: 60 * 60_000,
    message: 'Please try again in a few minutes.',
  },
  /**
   * Internship, Campus2Career and Academic Projects (2026-12-09): 20 an hour per address, per form —
   * higher than the two above because students of one college often share one network address.
   */
  websiteInternshipApply: { max: 20, windowMs: 60 * 60_000, message: 'Please try again in a few minutes.' },
  websiteCampus2CareerEnquiry: { max: 20, windowMs: 60 * 60_000, message: 'Please try again in a few minutes.' },
  websiteProjectEnquiry: { max: 20, windowMs: 60 * 60_000, message: 'Please try again in a few minutes.' },
  /**
   * Ad landing pages (landing-page-leads, 2026-12-10): 60 per 10 minutes per address. Generous on
   * purpose — paid traffic is mostly mobile data, where many visitors share one carrier address.
   */
  landingLead: { max: 60, windowMs: 10 * 60_000, message: 'Too many tries. Please wait a few minutes and try again.' },
  /**
   * The website relay's visitor-event batches (website-events): 300 a minute, counted per
   * tracking key (a fingerprint of it, never the key) — one server calls, so its address says nothing.
   */
  websiteEvents: {
    max: 300, windowMs: 60_000,
    keyBy: req => {
      const k = String(req.headers['x-tracking-key'] || '').trim();
      return k ? `key:${crypto.createHash('sha256').update(k).digest('hex').slice(0, 16)}` : null;
    },
    message: 'Too many event batches.',
  },
  websiteIp: {
    max: 60, windowMs: 60 * 60_000,
    message: 'Too many requests from this network. Please try again later.',
  },
  /**
   * The activity beacon. Cheap per call, but every browser sends them continuously.
   *
   * COUNTED BY VISITOR, NOT BY ADDRESS. This is the case the address would get wrong: a whole
   * college browsing from one router shares one public IP, so an IP-keyed limit would let the
   * first few students silence the trail for everybody else — and a screen built to show what a
   * college did during a demo would go blank precisely when a college is demoing. The visitor id
   * is forgeable, but forging it only lets a stranger fill their own bucket.
   *
   * The allowance is deliberately loose. A member working through an assessment produces a page
   * view and several actions a minute, batched ten at a time, and a limit that clips an ordinary
   * session would leave gaps in the timeline that read as the member having stopped.
   */
  activityBeacon: {
    max: 300, windowMs: 15 * 60_000,
    keyBy: req => {
      const v = String((req.body || {}).visitorId ?? '').trim();
      return v ? `v:${v.slice(0, 80)}` : '';
    },
    message: 'Too much activity reported from this browser.',
  },
  /** Every call here is a paid AI generation. */
  aiGenerate: {
    max: 12, windowMs: 60 * 60_000,
    message: 'You have made a lot of requests just now. Please try again shortly.',
  },
  /** Interview start and evaluation — expensive, and already state-guarded. */
  aiInterview: {
    max: 20, windowMs: 60 * 60_000,
    message: 'Too many interview requests. Please try again shortly.',
  },
  /**
   * Admin AI drafting. Rarer, but a loop here bills the tenant.
   *
   * Raised from 30 to 120. Thirty was tuned for topping up an established bank; filling one
   * from empty is a different job — the coverage screen's bulk button makes ONE call per
   * empty role-skill-difficulty slot, so a real sweep runs into three figures and stopped
   * halfway with "try again shortly", leaving the bank half-filled and the admin unsure
   * which slots had landed.
   *
   * Still capped, because the reason for a cap has not changed: every call is billed, and a
   * misfiring loop spends money with nothing to show. 120 covers any sweep somebody would
   * deliberately run and still stops one that has gone wrong.
   */
  adminAi: {
    max: 120, windowMs: 60 * 60_000,
    message: 'Too many generation requests in the last hour. Wait a few minutes, or use the '
      + 'draftQuestionsForEmptySkills script for a large sweep.',
  },
  /**
   * Public hackathon registration — unauthenticated, writes a row, and opens a payment order.
   *
   * COUNTED PER TEAM LEAD'S MOBILE, not per address, for the reason the signup policy gives:
   * a college computer lab is one public IP, and counting there would stop the sixth team of
   * the day registering because five classmates went first. A team that legitimately retries
   * after a failed payment should never meet this.
   */
  hackathonRegister: {
    max: 10, windowMs: 30 * 60_000,
    keyBy: req => mobileSubject(((req.body || {}).members || [])[0]?.mobile),
    message: 'Too many registration attempts for this mobile number. Please try again shortly.',
  },
  /** The Placement Program ad form, per mobile: a few honest retries, not a flood. */
  placementRegister: {
    max: 6, windowMs: 15 * 60_000,
    keyBy: req => mobileSubject((req.body || {}).mobile),
    message: 'Too many submissions for this mobile number. Please try again in a few minutes.',
  },
  /** A backstop on the address, sized for a shared connection rather than a person. */
  hackathonPayment: {
    max: 60, windowMs: 30 * 60_000,
    message: 'Too many payment checks just now. Please wait a moment and try again.',
  },
  /** Money moves. Bounded so a stuck client cannot open orders indefinitely. */
  payment: {
    max: 20, windowMs: 60 * 60_000,
    message: 'Too many payment attempts. Please wait a moment and try again.',
  },
  redemption: {
    max: 20, windowMs: 60 * 60_000,
    message: 'Too many redemption attempts. Please wait a moment and try again.',
  },
  /** Problem Bank AI drafting — each call is several model requests plus judge runs. */
  problemBankAi: {
    max: 20, windowMs: 60 * 60_000,
    message: 'Too many AI generations this hour. Please wait a little and try again.',
  },
  /**
   * Event API registrations from the website, per address. Sized for a college lab registering
   * together behind one public IP; one person registering twice is handled by the event's own
   * one-per-mobile rule, not by this.
   */
  /** A guest opening their live-class join link. Generous: the page polls until the class starts. */
  liveJoin: {
    max: 600, windowMs: 15 * 60_000,
    message: 'Too many attempts to open this class from this network.',
  },
  /** College Data intake API — per key. */
  collegeDataApi: {
    max: 120, windowMs: 15 * 60_000,
    message: 'Too many calls with this API key. Send up to 1000 contacts per call.',
    keyBy: (req) => String(req.headers['x-api-key'] || '').slice(0, 20) || null,
  },
  eventSubmit: {
    max: 300, windowMs: 15 * 60_000,
    message: 'Too many registrations from this network.',
  },
  /** Problem Bank studio runs and output generation — they share the code runner with students. */
  problemBankRun: {
    max: 60, windowMs: 10 * 60_000,
    message: 'Too many runs in a short time. Please wait a moment — the code runner is shared with students.',
  },
  /** Learners pressing Run on a coding problem. Generous: running is how people debug. */
  codingPracticeRun: {
    max: 40, windowMs: 5 * 60_000,
    message: 'You are running code very quickly — wait a few seconds and try again.',
  },
  /** The practice library: running AND submitting share one budget, since both use the judge. 20 a minute per member. */
  practiceLibraryJudge: {
    max: 20, windowMs: 60_000,
    message: 'You are running code very quickly: 20 runs a minute is the limit.',
  },
  /** Learners submitting a coding problem for grading (runs every hidden test). */
  codingPracticeSubmit: {
    max: 20, windowMs: 5 * 60_000,
    message: 'Too many submissions in a few minutes. Take a moment to check your code, then submit again.',
  },
  /**
   * Help & Support, counted per signed-in person (the default key). A person with a real problem
   * raises one or two tickets; ten in an hour is a script or a loop in the client.
   */
  supportTicketCreate: {
    max: 10, windowMs: 60 * 60_000,
    message: 'You have raised several tickets in a short time. Our team will see the ones you have sent.',
  },
  /** Replies on tickets: a conversation, not a flood. */
  supportTicketMessage: {
    max: 30, windowMs: 10 * 60_000,
    message: 'You are sending messages very quickly.',
  },
  /** The support assistant. Each message is a paid AI call. */
  supportChat: {
    max: 20, windowMs: 10 * 60_000,
    message: 'You have sent a lot of messages to the assistant in a few minutes.',
  },
  /** Browser error reports. A broken page can loop; this keeps one tab from flooding the monitor. */
  clientErrors: {
    max: 30, windowMs: 60_000,
    message: 'Too many error reports.',
  },
  /** Help Center search, typed live as suggestions, so allowed to be busy. */
  supportSearch: {
    max: 120, windowMs: 60_000,
    message: 'Searching very quickly.',
  },
} satisfies Record<string, RateLimitPolicy>;

export type PolicyName = keyof typeof POLICIES;

interface Bucket { count: number; resetAt: number }

/**
 * The counters.
 *
 * Swept lazily on read rather than on a timer: a timer would keep the process awake and
 * would have to be torn down in tests, and an entry nobody asks about again costs one map
 * slot until the next sweep touches it.
 */
const buckets = new Map<string, Bucket>();
let lastSweep = 0;
const SWEEP_EVERY_MS = 5 * 60_000;

function sweep(now: number) {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}

/**
 * Who is being counted.
 *
 * An authenticated user is counted BY USER, so one member exhausting their allowance cannot
 * lock out everybody behind the same office NAT — which is the normal case for a college.
 * Only unauthenticated traffic falls back to the address, where there is nothing else.
 */
export function rateLimitKey(req: Request, name: PolicyName): string {
  const explicit = (POLICIES[name] as RateLimitPolicy).keyBy?.(req);
  if (explicit) return `${name}:${explicit}`;
  const userId = (req as any).user?.id;
  const who = userId ? `u:${userId}` : `ip:${req.ip || 'unknown'}`;
  return `${name}:${who}`;
}

/**
 * The wait, said the way a person would say it.
 *
 * Being refused without being told for how long is the part that reads as broken rather
 * than as a limit — there is nothing to do but keep clicking. Retry-After already carries
 * the number for machines; this is the same fact for the human reading the screen, so it
 * gives nothing away that the response did not already contain.
 */
export function humanWait(sec: number): string {
  if (sec <= 90) return `${Math.max(1, Math.ceil(sec / 10) * 10)} seconds`;
  const min = Math.ceil(sec / 60);
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'}`;
  const hr = Math.round(min / 60);
  return `${hr} hour${hr === 1 ? '' : 's'}`;
}

/** Test seam. Nothing in production calls this. */
export const __resetRateLimits = () => { buckets.clear(); lastSweep = 0; };

export interface ConsumeResult { allowed: boolean; remaining: number; retryAfterSec: number }

/** The decision, without Express — so it can be reasoned about and tested directly. */
export function consume(key: string, policy: RateLimitPolicy, now = Date.now()): ConsumeResult {
  sweep(now);
  const b = buckets.get(key);

  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + policy.windowMs });
    return { allowed: true, remaining: policy.max - 1, retryAfterSec: 0 };
  }
  if (b.count >= policy.max) {
    return { allowed: false, remaining: 0, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  }
  b.count += 1;
  return { allowed: true, remaining: policy.max - b.count, retryAfterSec: 0 };
}

/**
 * Express middleware for a named policy.
 *
 * 429 with `Retry-After`, so a well-behaved client backs off rather than tightening its
 * loop. The message names no limit and no counter — an attacker learns nothing about the
 * policy from being refused by it.
 */
export const rateLimit = (name: PolicyName) => (req: Request, res: Response, next: NextFunction) => {
  const policy = POLICIES[name];
  const result = consume(rateLimitKey(req, name), policy);

  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSec));
    return res.status(429).json({
      success: false,
      message: `${policy.message} Please try again in ${humanWait(result.retryAfterSec)}.`,
      retryAfterSec: result.retryAfterSec,
    });
  }
  next();
};
