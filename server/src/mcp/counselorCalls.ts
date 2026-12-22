import mongoose from 'mongoose';
import CallyzerCall from '../models/CallyzerCall';
import Lead from '../models/Lead';
import User from '../models/User';
import { McpError } from './oauthPolicy';
import { readCallyzerAudio, recordingStorageConfigured } from './recordings';

const oid = (s: string) => new mongoose.Types.ObjectId(s);
export const counselorScope = 'mcp_counselor_recordings_read';
export const dateProperty = { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' };

/** Inclusive Indian calendar dates, using the actual phone call time rather than sync time. */
export function counselorDateRange(start: string, end: string) {
  const parse = (s: string) => {
    const d = new Date(s + 'T00:00:00.000Z');
    if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== s) throw new McpError('invalid_arguments');
    return +d - 19800000;
  };
  const from = parse(start), through = parse(end);
  if (through < from || through - from >= 90 * 86400000) throw new McpError('invalid_arguments');
  return { $gte: new Date(from), $lt: new Date(through + 86400000) };
}

export function counselorPipeline(tenantId: any, ownership: any, args: any, selected: boolean, sales = false): any[] {
  const match: any = { tenantId };
  if (selected) match._id = oid(args.recordId);
  else {
    match[sales ? 'createdAt' : 'callAt'] = counselorDateRange(args.startDate, args.endDate);
    if (args.after) match._id = { $gt: oid(args.after) };
    if (args.counselorId) match[sales ? 'recordedBy' : 'userId'] = oid(args.counselorId);
  }
  const pipeline: any[] = [{ $match: match },
    { $lookup: { from: Lead.collection.name, let: { lead: '$leadId' }, pipeline: [
      { $match: { $and: [{ tenantId, archivedAt: null }, ownership, { $expr: { $eq: ['$_id', '$$lead'] } }] } },
      { $project: { _id: 1 } },
    ], as: 'authorizedLead' } }, { $match: { 'authorizedLead.0': { $exists: true } } }];
  if (!selected || sales) {
    pipeline.push({ $lookup: { from: User.collection.name, let: { user: sales ? '$recordedBy' : '$userId' }, pipeline: [
      { $match: { tenantId, role: { $ne: 'STUDENT' }, $expr: { $eq: ['$_id', '$$user'] } } },
      { $project: { firstName: 1, lastName: 1 } },
    ], as: 'counselor' } });
    if (sales) pipeline.push({ $match: { 'counselor.0': { $exists: true } } });
    if (!selected && args.counselorName) {
      const name = args.counselorName.trim().toLowerCase();
      if (!name) throw new McpError('invalid_arguments');
      pipeline.push({ $match: { $expr: { $anyElementTrue: [{ $map: {
        input: '$counselor', as: 'c', in: { $or: [
          { $eq: [{ $toLower: { $ifNull: ['$$c.firstName', ''] } }, { $literal: name }] },
          { $eq: [{ $toLower: { $trim: { input: { $concat: [{ $ifNull: ['$$c.firstName', ''] }, ' ', { $ifNull: ['$$c.lastName', ''] }] } } } }, { $literal: name }] },
        ] },
      } }] } } });
    }
  }
  return pipeline;
}

export async function executeCounselorCall(name: string, tenantId: any, ownership: any, args: any) {
  const selected = name !== 'codebegun_counselor_calls';
  const pipeline = counselorPipeline(tenantId, ownership, args, selected);
  if (!selected) {
    const limit = args.limit ?? 20;
    const rows = await CallyzerCall.aggregate([...pipeline, { $sort: { _id: 1 } }, { $limit: limit + 1 },
      { $project: { leadId: 1, userId: 1, counselor: 1, callAt: 1, callType: 1, durationSec: 1,
        hasStoredRecording: { $ne: [{ $ifNull: ['$recordingKey', ''] }, ''] },
        hasProviderRecording: { $ne: [{ $ifNull: ['$recordingUrl', ''] }, ''] },
        recordingAttempts: 1, refreshAttempts: 1,
      } },
    ]).option({ maxTimeMS: 5000 });
    const more = rows.length > limit;
    if (more) rows.pop();
    return { source: 'callyzer', items: rows, nextCursor: more ? String(rows[rows.length - 1]._id) : null,
      audioStorageConfigured: recordingStorageConfigured(String(tenantId)), transcriptSupported: false };
  }
  const [row] = await CallyzerCall.aggregate([...pipeline, { $limit: 1 },
    { $project: { callyzerId: 1, recordingKey: 1, recordingUrl: 1, recordingAttempts: 1, refreshAttempts: 1, durationSec: 1 } },
  ]).option({ maxTimeMS: 5000 });
  if (!row) throw new McpError('recording_not_found', 404);
  if (name === 'codebegun_counselor_call_transcript') {
    // Callyzer does not store transcripts in this schema. Never substitute an unrelated
    // sales upload or an Outpero transcript, or start a paid job.
    return { recordId: String(row._id), available: false, reason: 'no_callyzer_transcript_storage', source: 'callyzer' };
  }
  // Callyzer's legacy key normalization can collide. Do not serve an ambiguous object.
  const ambiguous = row.recordingKey && await CallyzerCall.collection.countDocuments({ tenantId, recordingKey: row.recordingKey }, { limit: 2, maxTimeMS: 5000 }) > 1;
  if (name === 'codebegun_counselor_call_audio') {
    if (ambiguous) throw new McpError('recording_not_found', 404);
    return readCallyzerAudio(String(tenantId), row);
  }
  const result = { recordId: String(row._id), source: 'callyzer', hasProviderRecording: !!row.recordingUrl,
    hasStoredRecording: !!row.recordingKey, recordingAttempts: row.recordingAttempts ?? 0,
    refreshAttempts: row.refreshAttempts ?? 0, durationSec: row.durationSec ?? 0,
    audioStorageConfigured: recordingStorageConfigured(String(tenantId)) };
  if (ambiguous) return { ...result, storageHealth: 'ambiguous_storage_key' };
  if (!row.recordingKey) return { ...result, storageHealth: 'not_saved' };
  try {
    await readCallyzerAudio(String(tenantId), row);
    return { ...result, storageHealth: 'readable' };
  } catch (e) {
    if (!(e instanceof McpError)) throw e;
    return { ...result, storageHealth: e.code };
  }
}
