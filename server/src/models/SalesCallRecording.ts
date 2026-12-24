import mongoose, { Schema, Document } from 'mongoose';
import { leadScopePlugin } from '../services/leadAccess';

export type SalesCallStatus = 'uploaded' | 'processing' | 'processed' | 'failed';

export interface ISalesCallAnalysis {
  transcript: string;
  summary: string;
  /** 0-100 overall quality score */
  qualityScore: number;
  /** Specific dimension scores */
  scores: {
    opening: number;          // How well the call was opened
    needsDiscovery: number;   // Understood lead requirements
    productKnowledge: number; // Accurately explained course/product
    objectionHandling: number; // Handled objections effectively
    closingAttempt: number;   // Attempted to close / next step
    professionalism: number;  // Tone, language, empathy
  };
  keyMoments: string[];       // Notable moments (positive or negative)
  improvements: string[];     // Coaching suggestions
  competitorsMentioned: string[];
  sentimentOverall: 'positive' | 'neutral' | 'negative';
  leadInterestLevel: 'high' | 'medium' | 'low' | 'unknown';
  callDurationSeconds: number;
  wordsPerMinute: number;
  processedAt: Date;
  model: string;
  // ── Coach v2 (docs/design/sales-call-coach.md). Absent on v1 analyses. ──
  /** 2 = coached against the playbook. Missing/1 = the old generic analysis. */
  version?: number;
  playbookVersion?: number;
  language?: string;
  callType?: string;
  /** English translation of `transcript`, made only when someone asks for it. */
  transcriptEnglish?: string;
  /** Speech-to-text timings, when the model gives them (lets a tip jump to its place in the audio). */
  segments?: { start: number; text: string }[];
  topTip?: string;
  strengths?: { quote: string; why: string }[];
  moments?: ICoachMoment[];
  playbookSteps?: { step: string; status: 'done' | 'partly' | 'missed'; note?: string }[];
  wrongInfo?: { said: string; correct: string }[];
  nextCall?: string;
  objectionsRaised?: string[];
  /** Too little was said to coach. */
  tooShort?: boolean;
}

export interface ICoachMoment {
  kind: string;
  leadSaid?: string;
  agentSaid?: string;
  why: string;
  betterLine: string;
  betterLineEnglish?: string;
  playbookRef?: string;
  atSec?: number;
}

export interface ISalesCallRecording extends Document {
  tenantId: mongoose.Types.ObjectId;
  leadId: mongoose.Types.ObjectId;
  recordedBy: mongoose.Types.ObjectId;        // The salesperson
  audioUrl: string;                            // Stored file path
  fileName: string;
  fileSize: number;                            // Bytes
  mimeType: string;
  durationSeconds?: number;
  /** When the call itself started: read from the phone's file name, else the upload time. */
  callStartedAt?: Date;
  status: SalesCallStatus;
  processingProgress: number;                  // 0-100
  analysis?: ISalesCallAnalysis;
  errorMessage?: string;
  notes?: string;                              // Manual notes by manager
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  /** Counsellors' 👍/👎 on each coaching card. */
  feedback?: { momentIndex: number; useful: boolean; by: mongoose.Types.ObjectId; at: Date }[];
  /** Failed processing tries (the stuck-call sweep stops at 3). */
  attempts?: number;
  /** Do not retry before this (set when the AI service is out of credits or rate limited). */
  retryAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ScoresSchema = new Schema(
  {
    opening:           { type: Number, min: 0, max: 100, default: 0 },
    needsDiscovery:    { type: Number, min: 0, max: 100, default: 0 },
    productKnowledge:  { type: Number, min: 0, max: 100, default: 0 },
    objectionHandling: { type: Number, min: 0, max: 100, default: 0 },
    closingAttempt:    { type: Number, min: 0, max: 100, default: 0 },
    professionalism:   { type: Number, min: 0, max: 100, default: 0 },
  },
  { _id: false }
);

const AnalysisSchema = new Schema(
  {
    transcript:           { type: String, default: '' },
    summary:              { type: String, default: '' },
    qualityScore:         { type: Number, min: 0, max: 100, default: 0 },
    scores:               { type: ScoresSchema, default: {} },
    keyMoments:           [{ type: String }],
    improvements:         [{ type: String }],
    competitorsMentioned: [{ type: String }],
    sentimentOverall:     { type: String, enum: ['positive', 'neutral', 'negative'], default: 'neutral' },
    leadInterestLevel:    { type: String, enum: ['high', 'medium', 'low', 'unknown'], default: 'unknown' },
    callDurationSeconds:  { type: Number, default: 0 },
    wordsPerMinute:       { type: Number, default: 0 },
    processedAt:          { type: Date },
    model:                { type: String, default: '' },
    version:              { type: Number },
    playbookVersion:      { type: Number },
    language:             { type: String },
    callType:             { type: String },
    transcriptEnglish:    { type: String },
    segments:             [{ _id: false, start: Number, text: String }],
    topTip:               { type: String },
    strengths:            [{ _id: false, quote: String, why: String }],
    moments:              [{ _id: false, kind: String, leadSaid: String, agentSaid: String, why: String, betterLine: String, betterLineEnglish: String, playbookRef: String, atSec: Number }],
    playbookSteps:        [{ _id: false, step: String, status: { type: String, enum: ['done', 'partly', 'missed'] }, note: String }],
    wrongInfo:            [{ _id: false, said: String, correct: String }],
    nextCall:             { type: String },
    objectionsRaised:     [{ type: String }],
    tooShort:             { type: Boolean },
  },
  { _id: false }
);

const SalesCallRecordingSchema = new Schema(
  {
    tenantId:            { type: mongoose.Types.ObjectId, ref: 'Tenant', required: true },
    leadId:              { type: mongoose.Types.ObjectId, ref: 'Lead', required: true },
    recordedBy:          { type: mongoose.Types.ObjectId, ref: 'User', required: true },
    audioUrl:            { type: String, required: true, trim: true },
    fileName:            { type: String, required: true, trim: true },
    fileSize:            { type: Number, default: 0 },
    mimeType:            { type: String, default: 'audio/mpeg' },
    durationSeconds:     { type: Number },
    callStartedAt:       { type: Date },
    status:              { type: String, enum: ['uploaded', 'processing', 'processed', 'failed'], default: 'uploaded' },
    processingProgress:  { type: Number, min: 0, max: 100, default: 0 },
    analysis:            { type: AnalysisSchema },
    errorMessage:        { type: String },
    notes:               { type: String },
    reviewedBy:          { type: mongoose.Types.ObjectId, ref: 'User' },
    reviewedAt:          { type: Date },
    feedback:            [{ _id: false, momentIndex: Number, useful: Boolean, by: { type: mongoose.Types.ObjectId, ref: 'User' }, at: Date }],
    attempts:            { type: Number, default: 0 },
    retryAt:             { type: Date },
  },
  { timestamps: true }
);

SalesCallRecordingSchema.index({ tenantId: 1, leadId: 1 });
SalesCallRecordingSchema.index({ tenantId: 1, recordedBy: 1 });
SalesCallRecordingSchema.index({ tenantId: 1, status: 1 });
SalesCallRecordingSchema.index({ tenantId: 1, callStartedAt: 1 });

// Campaign-limited people see only their leads' rows (services/leadAccess.ts).
SalesCallRecordingSchema.plugin(leadScopePlugin, { path: 'leadId' });
export default mongoose.model<ISalesCallRecording>('SalesCallRecording', SalesCallRecordingSchema);
