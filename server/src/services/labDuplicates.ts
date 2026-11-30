import mongoose from 'mongoose';
import ThinkingQuestion from '../models/ThinkingQuestion';
import ThinkingDay, { ThinkingAnswer } from '../models/ThinkingDay';
import DailyChallenge from '../models/DailyChallenge';
import DemoPlan from '../models/DemoPlan';
import LmsDemoConfig from '../models/LmsDemoConfig';
import CommunicationChallenge from '../models/CommunicationChallenge';
import CommunicationAttempt from '../models/CommunicationAttempt';
import CommunicationSchedule from '../models/CommunicationSchedule';
import { LabTrackItem } from '../models/LabTrack';

/**
 * "Remove duplicates" for the Thinking Lab bank and the Communication Lab.
 *
 * Two questions are the same when they have the same type and the same words, ignoring capitals,
 * spacing and punctuation (the statement for a Thinking Lab question — two titles on one question
 * are still one question — and title + description for a speaking challenge).
 *
 * In each group ONE copy is kept: the published (active) one, then the one students have been given
 * most, then the oldest. For every other copy:
 *   - plans that name it (lab-track days, demo plans) are moved to the kept copy, so no day goes empty;
 *   - if any student has ever been given it, it is RETIRED (Thinking Lab) or switched off
 *     (Communication Lab), so their history and reports still open;
 *   - otherwise it is deleted.
 * The preview shows exactly this before anything is changed.
 */

const norm = (s: any) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
const oid = (v: any) => new mongoose.Types.ObjectId(String(v));

export interface DupGroup {
  key: string;
  keep: { _id: string; title: string; status: string; served: number; number?: number };
  extras: { _id: string; title: string; status: string; served: number; number?: number; action: 'delete' | 'retire' }[];
}

// ── Thinking Lab bank ─────────────────────────────────────────────────────────────

const STATUS_RANK: Record<string, number> = { PUBLISHED: 0, DRAFT: 1, RETIRED: 2 };
const bankKey = (q: any) => {
  const body = norm(q.statement);
  return `${q.type}|${body.length >= 30 ? body : `${norm(q.title)}|${body}`}`;
};

/** Ids of bank questions some student has been given (their history must keep opening). */
async function bankUsed(ids: mongoose.Types.ObjectId[]): Promise<Set<string>> {
  const [a, b, c, d] = await Promise.all([
    DailyChallenge.distinct('problemId', { problemId: { $in: ids }, contentKind: 'question' }),
    ThinkingAnswer.distinct('questionId', { questionId: { $in: ids } }),
    ThinkingDay.distinct('items.questionId', { 'items.questionId': { $in: ids } }),
    ThinkingDay.distinct('practice.questionId', { 'practice.questionId': { $in: ids } }),
  ]);
  return new Set([...a, ...b, ...c, ...d].map(String));
}

export async function findBankDuplicates(): Promise<DupGroup[]> {
  // A copy retired by an earlier clean-up (or by hand) is no longer a live duplicate.
  const rows: any[] = await ThinkingQuestion.find({ status: { $ne: 'RETIRED' } }).select('type title statement status timesServed number createdAt').lean();
  const groups = new Map<string, any[]>();
  for (const r of rows) {
    const k = bankKey(r);
    const g = groups.get(k); g ? g.push(r) : groups.set(k, [r]);
  }
  const dupes = [...groups.entries()].filter(([, g]) => g.length > 1);
  if (!dupes.length) return [];
  const used = await bankUsed(dupes.flatMap(([, g]) => g.map((q) => q._id)));
  return dupes.map(([key, g]) => {
    const sorted = g.slice().sort((x, y) =>
      (STATUS_RANK[x.status] ?? 3) - (STATUS_RANK[y.status] ?? 3)
      || (y.timesServed || 0) - (x.timesServed || 0)
      || (x.number || 0) - (y.number || 0));
    const view = (q: any) => ({ _id: String(q._id), title: q.title, status: q.status, served: q.timesServed || 0, number: q.number });
    return {
      key,
      keep: view(sorted[0]),
      extras: sorted.slice(1).map((q) => ({
        ...view(q), action: (used.has(String(q._id)) || (q.timesServed || 0) > 0) ? 'retire' as const : 'delete' as const,
      })),
    };
  }).sort((a, b) => a.keep.title.localeCompare(b.keep.title));
}

export async function removeBankDuplicates(): Promise<{ groups: number; deleted: number; retired: number; repointed: number }> {
  const groups = await findBankDuplicates();
  let deleted = 0; let retired = 0; let repointed = 0;
  for (const g of groups) {
    const keep = oid(g.keep._id);
    for (const x of g.extras) {
      const id = oid(x._id);
      repointed += await repointTrackItems('thinking', id, keep);
      repointed += await repointDemoLists(id, keep);
      if (x.action === 'retire') {
        await ThinkingQuestion.updateOne({ _id: id }, { $set: { status: 'RETIRED' } });
        retired++;
      } else {
        await ThinkingQuestion.deleteOne({ _id: id });
        deleted++;
      }
    }
  }
  return { groups: groups.length, deleted, retired, repointed };
}

/** Demo plans (CareerPilot and LMS) list question ids in order: swap in the kept one, without repeating it. */
async function repointDemoLists(from: mongoose.Types.ObjectId, to: mongoose.Types.ObjectId): Promise<number> {
  let n = 0;
  const swap = (list: any[]) => {
    const out = list.map((v) => (String(v) === String(from) ? to : v));
    return out.filter((v, i) => out.findIndex((w) => String(w) === String(v)) === i);
  };
  // CareerPilot demo plans: years is a map of year -> config, each with its own ordered thinkingIds.
  const plans: any[] = await DemoPlan.find({}).select('years').lean();
  for (const p of plans) {
    const set: Record<string, string[]> = {};
    for (const [year, cfg] of Object.entries<any>(p.years || {})) {
      const ids: string[] = (cfg?.thinkingIds || []).map(String);
      if (ids.includes(String(from))) set[`years.${year}.thinkingIds`] = swap(ids).map(String);
    }
    if (Object.keys(set).length) { await DemoPlan.updateOne({ _id: p._id }, { $set: set }); n += Object.keys(set).length; }
  }
  // LMS demo configs: content.thinkingIds.
  const configs: any[] = await LmsDemoConfig.find({ 'content.thinkingIds': from }).select('content.thinkingIds').lean();
  for (const c of configs) {
    await LmsDemoConfig.updateOne({ _id: c._id }, { $set: { 'content.thinkingIds': swap(c.content?.thinkingIds || []) } });
    n++;
  }
  return n;
}

/**
 * A lab-track day that names the duplicate names the kept question instead; when the day already
 * holds the kept one, the duplicate's slot is simply dropped.
 */
async function repointTrackItems(lab: 'thinking' | 'communication', from: mongoose.Types.ObjectId, to: mongoose.Types.ObjectId): Promise<number> {
  const items: any[] = await LabTrackItem.find({ contentId: from }).lean();
  let n = 0;
  for (const it of items) {
    if (lab === 'thinking' && it.contentKind && it.contentKind !== 'question') continue;
    const clash = await LabTrackItem.exists({ trackId: it.trackId, dayIndex: it.dayIndex, contentId: to });
    if (clash) await LabTrackItem.deleteOne({ _id: it._id });
    else await LabTrackItem.updateOne({ _id: it._id }, { $set: { contentId: to } });
    n++;
  }
  return n;
}

// ── Communication Lab (each institute's own challenges) ───────────────────────────

const commKey = (c: any) => `${c.challengeType || 'self_introduction'}|${norm(c.title)}|${norm(c.description)}`;

export async function findCommDuplicates(tenantId: string): Promise<DupGroup[]> {
  // A copy switched off by an earlier clean-up stays out (its students' history still points at it).
  const rows: any[] = await CommunicationChallenge.find({ tenantId: oid(tenantId), isCoach: { $ne: true }, duplicateOf: { $exists: false } })
    .select('challengeType title description active isSeed sequenceNumber createdAt').lean();
  const groups = new Map<string, any[]>();
  for (const r of rows) {
    const k = commKey(r);
    const g = groups.get(k); g ? g.push(r) : groups.set(k, [r]);
  }
  const dupes = [...groups.entries()].filter(([, g]) => g.length > 1);
  if (!dupes.length) return [];
  const ids = dupes.flatMap(([, g]) => g.map((c) => c._id));
  const [attempted, counts] = await Promise.all([
    CommunicationAttempt.distinct('challengeId', { challengeId: { $in: ids } }),
    CommunicationAttempt.aggregate([{ $match: { challengeId: { $in: ids } } }, { $group: { _id: '$challengeId', n: { $sum: 1 } } }]),
  ]);
  const usedSet = new Set(attempted.map(String));
  const served = new Map(counts.map((c: any) => [String(c._id), c.n as number]));
  return dupes.map(([key, g]) => {
    const sorted = g.slice().sort((x, y) =>
      Number(!!y.active) - Number(!!x.active)
      || (served.get(String(y._id)) || 0) - (served.get(String(x._id)) || 0)
      || Number(!!y.isSeed) - Number(!!x.isSeed)
      || +new Date(x.createdAt || 0) - +new Date(y.createdAt || 0));
    const view = (c: any) => ({ _id: String(c._id), title: c.title, status: c.active ? 'ACTIVE' : 'OFF', served: served.get(String(c._id)) || 0 });
    return {
      key,
      keep: view(sorted[0]),
      extras: sorted.slice(1).map((c) => ({ ...view(c), action: usedSet.has(String(c._id)) ? 'retire' as const : 'delete' as const })),
    };
  }).sort((a, b) => a.keep.title.localeCompare(b.keep.title));
}

export async function removeCommDuplicates(tenantId: string): Promise<{ groups: number; deleted: number; retired: number; repointed: number }> {
  const groups = await findCommDuplicates(tenantId);
  let deleted = 0; let retired = 0; let repointed = 0;
  for (const g of groups) {
    const keep = oid(g.keep._id);
    for (const x of g.extras) {
      const id = oid(x._id);
      repointed += await repointTrackItems('communication', id, keep);
      const sched = await CommunicationSchedule.updateMany({ challengeId: id }, { $set: { challengeId: keep } }).catch(() => ({ modifiedCount: 0 } as any));
      repointed += sched.modifiedCount || 0;
      if (x.action === 'retire') {
        await CommunicationChallenge.updateOne({ _id: id }, { $set: { active: false, duplicateOf: keep } });
        retired++;
      } else {
        await CommunicationChallenge.deleteOne({ _id: id });
        deleted++;
      }
    }
  }
  return { groups: groups.length, deleted, retired, repointed };
}
