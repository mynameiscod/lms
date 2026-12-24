import { Response } from 'express';
import path from 'path';
import mongoose from 'mongoose';
import multer from 'multer';
import fs from 'fs';
import crypto from 'crypto';
import { jwtSecret } from '../config/secrets';
import { AuthenticatedRequest } from '../types';
import SalesCallRecording from '../models/SalesCallRecording';
import { processCallRecording } from '../services/salesCallRecordingService';
import { translateTranscript } from '../services/salesCallCoachService';
import { callStartFromFileName } from '../services/salesCallStartTime';

// ── Multer config ─────────────────────────────────────────────────────────────
const ALLOWED_MIME_TYPES = [
  // Audio formats
  'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/wav', 'audio/x-wav',
  'audio/ogg', 'audio/webm', 'audio/m4a', 'audio/x-m4a', 'audio/aac',
  'audio/flac', 'audio/x-flac', 'audio/opus', 'audio/3gpp', 'audio/amr',
  // Video formats (calls recorded as video)
  'video/mp4', 'video/webm', 'video/mpeg', 'video/quicktime',
  'video/x-msvideo', 'video/3gpp', 'video/x-matroska',
  // Generic/fallback types browsers sometimes send
  'application/octet-stream',
];
const MAX_FILE_SIZE = 200 * 1024 * 1024; // 200 MB

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(process.cwd(), 'uploads', 'sales-calls');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.mp3';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  },
});

export const uploadMiddleware = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
}).single('audio');

// ── Helpers ───────────────────────────────────────────────────────────────────
function relPath(absPath: string): string {
  return absPath.replace(process.cwd(), '').replace(/\\/g, '/').replace(/^\//, '');
}

// ── Playing a recording ──────────────────────────────────────────────────────
// An <audio> tag cannot send the login header, so the list hands out a signed link that works for
// a few hours. Only people who can open the lead get it (the list route is behind the lead permissions).

const PLAY_LINK_HOURS = 6;
const playKey = () => `sales-call-play:${jwtSecret()}`;
const signPlay = (id: string, exp: number) => crypto.createHmac('sha256', playKey()).update(`${id}.${exp}`).digest('hex').slice(0, 40);

export function playUrlFor(id: string, now = Date.now(), hours = PLAY_LINK_HOURS, ext = ''): string {
  // Rounded to the hour so the link stays the same while the page refreshes (the browser can cache it).
  const exp = Math.floor(now / 3_600_000) * 3_600_000 + hours * 3_600_000;
  // `ext` (e.g. "wav") puts the file type in the path, for tools that go by the link's extension.
  const file = ext ? `audio.${ext}` : 'audio';
  return `/api/v1/public/sales-call-recordings/${id}/${file}?exp=${exp}&sig=${signPlay(id, exp)}`;
}

/** The file type of a stored recording as a link extension ("wav", "m4a"…), or '' when unknown. */
export function audioExtFor(audioUrl: string): string {
  const ext = path.extname(String(audioUrl || '')).toLowerCase().replace('.', '');
  return /^[a-z0-9]{2,5}$/.test(ext) ? ext : '';
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg',
  '.opus': 'audio/ogg', '.webm': 'audio/webm', '.flac': 'audio/flac', '.amr': 'audio/amr', '.3gp': 'audio/3gpp',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo', '.mpeg': 'video/mpeg',
};

/** GET /api/v1/public/sales-call-recordings/:id/audio?exp&sig — streams the file, with seeking (Range). */
export const playRecording = async (req: any, res: Response) => {
  try {
    const id = String(req.params.id || '');
    const exp = Number(req.query.exp);
    const sig = String(req.query.sig || '');
    if (!mongoose.isValidObjectId(id) || !Number.isFinite(exp) || !/^[a-f0-9]{40}$/.test(sig)) return res.status(404).json({ success: false, message: 'Recording not found' });
    if (Date.now() > exp) return res.status(410).json({ success: false, message: 'This play link has expired. Reload the lead page.' });
    const want = Buffer.from(signPlay(id, exp));
    if (!crypto.timingSafeEqual(want, Buffer.from(sig))) return res.status(404).json({ success: false, message: 'Recording not found' });
    const rec: any = await SalesCallRecording.findById(id).select('audioUrl mimeType').lean();
    if (!rec?.audioUrl) return res.status(404).json({ success: false, message: 'Recording not found' });
    const root = path.join(process.cwd(), 'uploads', 'sales-calls');
    const file = path.resolve(process.cwd(), rec.audioUrl);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return res.status(404).json({ success: false, message: 'The audio file is no longer on the server.' });
    const type = MIME_BY_EXT[path.extname(file).toLowerCase()] || (String(rec.mimeType || '').startsWith('audio/') || String(rec.mimeType || '').startsWith('video/') ? rec.mimeType : 'audio/mpeg');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    // sendFile answers Range requests itself, so the player can jump to any minute.
    res.sendFile(file, { headers: { 'Content-Type': type }, acceptRanges: true });
  } catch (e: any) {
    console.error('[sales-call] play failed', e?.message);
    if (!res.headersSent) res.status(500).json({ success: false, message: 'Could not load the recording' });
  }
};

// ── Controllers ───────────────────────────────────────────────────────────────

// POST /api/v1/sales-call-recordings
// Note: multer middleware (handleUpload) runs in the route before this handler
export const uploadRecording = async (req: AuthenticatedRequest, res: Response) => {
  const file = (req as any).file;
  if (!file) return res.status(400).json({ success: false, message: 'No audio file provided' });

  const { leadId, notes } = req.body;
  if (!leadId) {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    return res.status(400).json({ success: false, message: 'leadId is required' });
  }

  try {
    const recording = await SalesCallRecording.create({
      tenantId: new mongoose.Types.ObjectId(req.tenantId!),
      leadId: new mongoose.Types.ObjectId(leadId),
      recordedBy: new mongoose.Types.ObjectId(req.user!.id),
      audioUrl: relPath(file.path),
      fileName: file.originalname,
      fileSize: file.size,
      mimeType: file.mimetype,
      callStartedAt: callStartFromFileName(file.originalname, new Date()),
      notes,
      status: 'uploaded',
      processingProgress: 0,
    });

    // Fire-and-forget transcription + analysis
    processCallRecording(recording._id.toString()).catch((e) =>
      console.error('[SALES-CALL] Async processing error:', e.message)
    );

    res.status(201).json({ success: true, data: recording, message: 'Recording uploaded and queued for analysis' });
  } catch (error: any) {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/v1/sales-call-recordings?leadId=xxx
export const getRecordingsForLead = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { leadId } = req.query;
    if (!leadId) return res.status(400).json({ success: false, message: 'leadId is required' });

    const recordings = await SalesCallRecording.find({
      tenantId: new mongoose.Types.ObjectId(req.tenantId!),
      leadId: new mongoose.Types.ObjectId(leadId as string),
    })
      .populate('recordedBy', 'name email')
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, data: recordings.map((r: any) => ({ ...r, playUrl: playUrlFor(String(r._id)) })) });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/v1/sales-call-recordings/:id
export const getRecordingById = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const recording = await SalesCallRecording.findOne({
      _id: req.params.id,
      tenantId: new mongoose.Types.ObjectId(req.tenantId!),
    })
      .populate('recordedBy', 'name email')
      .populate('reviewedBy', 'name email');

    if (!recording) return res.status(404).json({ success: false, message: 'Recording not found' });
    res.json({ success: true, data: recording });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/v1/sales-call-recordings/:id/reanalyze
export const reanalyzeRecording = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const recording = await SalesCallRecording.findOne({
      _id: req.params.id,
      tenantId: new mongoose.Types.ObjectId(req.tenantId!),
    });
    if (!recording) return res.status(404).json({ success: false, message: 'Recording not found' });
    if (recording.status === 'processing') {
      return res.status(409).json({ success: false, message: 'Already processing' });
    }

    await SalesCallRecording.findByIdAndUpdate(req.params.id, {
      $set: { status: 'uploaded', processingProgress: 0, attempts: 0 },
      $unset: { errorMessage: '', retryAt: '' },
    });

    processCallRecording(req.params.id).catch((e) =>
      console.error('[SALES-CALL] Re-analyze error:', e.message)
    );

    res.json({ success: true, message: 'Re-analysis started' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// PATCH /api/v1/sales-call-recordings/:id/notes
export const updateNotes = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { notes } = req.body;
    const recording = await SalesCallRecording.findOneAndUpdate(
      { _id: req.params.id, tenantId: new mongoose.Types.ObjectId(req.tenantId!) },
      { $set: { notes, reviewedBy: new mongoose.Types.ObjectId(req.user!.id), reviewedAt: new Date() } },
      { new: true }
    );
    if (!recording) return res.status(404).json({ success: false, message: 'Recording not found' });
    res.json({ success: true, data: recording });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// DELETE /api/v1/sales-call-recordings/:id
export const deleteRecording = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const recording = await SalesCallRecording.findOne({
      _id: req.params.id,
      tenantId: new mongoose.Types.ObjectId(req.tenantId!),
    });
    if (!recording) return res.status(404).json({ success: false, message: 'Recording not found' });

    // Remove file from disk
    const filePath = path.join(process.cwd(), recording.audioUrl);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

    await recording.deleteOne();
    res.json({ success: true, message: 'Recording deleted' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/v1/sales-call-recordings/:id/feedback  { momentIndex, useful }
// A counsellor's 👍/👎 on one coaching card. One vote per person per card (a new vote replaces theirs).
export const giveFeedback = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const momentIndex = Number(req.body?.momentIndex);
    if (!Number.isInteger(momentIndex) || momentIndex < 0 || momentIndex > 10 || typeof req.body?.useful !== 'boolean') {
      return res.status(400).json({ success: false, message: 'momentIndex and useful are required' });
    }
    const filter = { _id: req.params.id, tenantId: new mongoose.Types.ObjectId(req.tenantId!) };
    const rec = await SalesCallRecording.findOne(filter).select('_id');
    if (!rec) return res.status(404).json({ success: false, message: 'Recording not found' });
    const by = new mongoose.Types.ObjectId(req.user!.id);
    await SalesCallRecording.updateOne(filter, { $pull: { feedback: { momentIndex, by } } });
    await SalesCallRecording.updateOne(filter, { $push: { feedback: { momentIndex, useful: req.body.useful, by, at: new Date() } } });
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/v1/sales-call-recordings/:id/translate — English version of the transcript, made once.
export const translateRecording = async (req: AuthenticatedRequest, res: Response) => {
  try {
    // Lead access is checked by the find (leadScopePlugin) before anything is spent.
    const rec = await SalesCallRecording.findOne({ _id: req.params.id, tenantId: new mongoose.Types.ObjectId(req.tenantId!) }).select('_id');
    if (!rec) return res.status(404).json({ success: false, message: 'Recording not found' });
    const english = await translateTranscript(req.tenantId!, req.params.id);
    res.json({ success: true, data: { transcriptEnglish: english } });
  } catch (error: any) {
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};
