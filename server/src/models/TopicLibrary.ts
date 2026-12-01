import mongoose, { Schema, Document, Types } from 'mongoose';
import { CONTENT_AUDIENCES, ContentAudience } from '../services/learnerAudience';

/**
 * The Topic Library: CodeBegun's predefined quiz and assignment for every topic of a course.
 *
 * A three-level tree, all in one collection so it reorders and renames with one model:
 *   track  — a course ("Java Full Stack")
 *   module — a part of it ("Core Java")
 *   topic  — one lesson ("OOP – Inheritance"), which holds the MASTER quiz and assignment
 *
 * THE MASTERS LIVE IN A RESERVED TENANT (services/topicLibraryService LIBRARY_TENANT_ID) that no
 * user belongs to. Every existing list, report, dashboard and student query is tenant-scoped, so
 * no screen can show a master or hand one to a student by accident. An institute that uses a topic
 * gets its OWN copy (Quiz.library / Assignment.library role 'copy'), and everything that already
 * works on quizzes and assignments works on that copy.
 *
 * `code` is a stable key ("JFS.CORE_JAVA.OOP_INHERITANCE") so the content seeds can be re-run
 * without making duplicates. Nodes added by hand get one generated.
 */
export type TopicNodeKind = 'track' | 'module' | 'topic';

export interface ITopicLibraryNode extends Document {
  _id: Types.ObjectId;
  kind: TopicNodeKind;
  code: string;
  title: string;
  description: string;
  /** module and topic: the course they belong to. */
  trackId?: Types.ObjectId | null;
  /** topic: the module it sits in. */
  moduleId?: Types.ObjectId | null;
  order: number;
  /** track: who it is for. Copies inherit it. */
  audience?: ContentAudience;
  /** track: an emoji or short word shown on its card. */
  icon?: string;
  /** track and topic: only published ones are shown to institutes. */
  status: 'draft' | 'published';
  /** topic: the masters, both in the library tenant. */
  quizId?: Types.ObjectId | null;
  assignmentId?: Types.ObjectId | null;
  createdBy?: string;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const TopicLibraryNodeSchema = new Schema<ITopicLibraryNode>({
  kind: { type: String, enum: ['track', 'module', 'topic'], required: true, index: true },
  code: { type: String, required: true, trim: true, uppercase: true, unique: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, default: '', maxlength: 2000 },
  trackId: { type: Schema.Types.ObjectId, ref: 'TopicLibraryNode', default: null, index: true },
  moduleId: { type: Schema.Types.ObjectId, ref: 'TopicLibraryNode', default: null, index: true },
  order: { type: Number, default: 0 },
  audience: { type: String, enum: [...CONTENT_AUDIENCES], default: 'all' },
  icon: { type: String, default: '', maxlength: 16 },
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  quizId: { type: Schema.Types.ObjectId, ref: 'Quiz', default: null },
  assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', default: null },
  createdBy: { type: String },
  updatedBy: { type: String },
}, { timestamps: true, collection: 'topic_library_nodes' });

TopicLibraryNodeSchema.index({ kind: 1, trackId: 1, moduleId: 1, order: 1 });

export const TopicLibraryNode = mongoose.model<ITopicLibraryNode>('TopicLibraryNode', TopicLibraryNodeSchema);

/**
 * Stamped on a Quiz or an Assignment that belongs to the Topic Library.
 *   master — the one copy in the library tenant. `version` goes up each time it is replaced.
 *   copy   — an institute's own copy. `masterId` + `version` say where it came from and how
 *            current it is: master.version > copy.version means "update available".
 */
export interface ILibraryStamp {
  role: 'master' | 'copy';
  nodeId: Types.ObjectId;
  masterId?: Types.ObjectId | null;
  version: number;
  copiedAt?: Date | null;
  /** Masters written by the content seed: a hash of the source, so a re-run only bumps the version when the content changed. */
  contentHash?: string | null;
}

export const LibraryStampSchema = new Schema<ILibraryStamp>({
  role: { type: String, enum: ['master', 'copy'], required: true },
  nodeId: { type: Schema.Types.ObjectId, ref: 'TopicLibraryNode', required: true },
  masterId: { type: Schema.Types.ObjectId, default: null },
  version: { type: Number, default: 1 },
  copiedAt: { type: Date, default: null },
  contentHash: { type: String, default: null },
}, { _id: false });
