/**
 * Course brochure PDFs for the website (2026-12-03).
 *
 * Upload → checked to really be a PDF (its first bytes, not its name) and at most 30 MB → stored on
 * Bunny when it is set up (else the uploads volume; both survive deploys) under a fresh name like
 * mern_full_stack-a1b2c3.pdf → served publicly by GET /api/v1/public/:slug/brochures/:file as
 * application/pdf, no login, never expiring.
 *
 * The course points to the new file only when its form is saved (websiteSectionsService). A file
 * the course stopped pointing to, or one uploaded and never saved, is kept 24 hours and then removed.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import mongoose from 'mongoose';
import * as bunny from './bunnyStorageService';
import { WebsiteBrochure } from '../models/WebsiteBrochure';
import { WebsiteContentError } from './websiteMediaService';

export const MAX_BROCHURE_BYTES = 30 * 1024 * 1024;
export const KEEP_MS = 24 * 60 * 60 * 1000;
const localRoot = () => path.join(process.cwd(), 'uploads', 'website-brochures');
const FILE_RE = /^[a-z0-9_]{2,40}-[a-f0-9]{6,12}\.pdf$/;

/** A real PDF starts with "%PDF-" (readers allow it anywhere in the first 1 KB). */
export function looksLikePdf(buf: Buffer): boolean {
  if (!buf || buf.length < 8) return false;
  return buf.subarray(0, 1024).includes(Buffer.from('%PDF-'));
}

export const isBrochureFileName = (s: string) => FILE_RE.test(s);

/** The file name at the end of one of OUR brochure links, or null for any other link. */
export function brochureFileOf(url: string): string | null {
  const m = /\/api\/v1\/public\/[^/]+\/brochures\/([^/?#]+)$/.exec(String(url || ''));
  return m && FILE_RE.test(m[1]) ? m[1] : null;
}

export async function saveBrochure(tenantId: string, courseKey: string, buf: Buffer, originalName: string, uploadedBy?: string) {
  if (!buf?.length) throw new WebsiteContentError('Choose a PDF to upload.');
  if (buf.length > MAX_BROCHURE_BYTES) throw new WebsiteContentError('The brochure is larger than 30 MB. Make the PDF smaller and try again.');
  if (!looksLikePdf(buf)) throw new WebsiteContentError('That file is not a PDF. Upload the brochure as a PDF.');
  const key = String(courseKey).toLowerCase();
  if (!/^[a-z0-9_]{2,40}$/.test(key)) throw new WebsiteContentError('Unknown course.');
  const fileName = `${key}-${crypto.randomBytes(3).toString('hex')}.pdf`;
  const rel = `website-brochures/${tenantId}/${fileName}`;
  let storage: 'bunny' | 'local' = 'local';
  if (bunny.isBunnyStorageConfigured()) {
    await bunny.uploadFile(rel, buf, 'application/pdf');
    storage = 'bunny';
  } else {
    const dir = path.join(localRoot(), tenantId);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, fileName), buf);
  }
  const row = await WebsiteBrochure.create({
    tenantId, courseKey: key, fileName, originalName: String(originalName || '').slice(0, 200), storage, path: rel, bytes: buf.length,
    uploadedBy: uploadedBy && mongoose.isValidObjectId(uploadedBy) ? uploadedBy : undefined,
  });
  // Tidy up while we are here: files nobody has pointed to for 24 hours.
  cleanupBrochures(tenantId).catch((e) => console.error('[brochures] cleanup failed', e?.message));
  return row;
}

/** Called when a course's brochure link changes on save: the new file is in use, the old one starts its 24 hours. */
export async function brochureLinkChanged(tenantId: string, courseKey: string, before: string, after: string) {
  const oldFile = brochureFileOf(before);
  const newFile = brochureFileOf(after);
  if (newFile === oldFile) return;
  if (newFile) await WebsiteBrochure.updateOne({ tenantId, fileName: newFile }, { $set: { usedAt: new Date(), replacedAt: null } });
  if (oldFile) await WebsiteBrochure.updateOne({ tenantId, fileName: oldFile }, { $set: { replacedAt: new Date() } });
}

/** Before saving: a brochure link of ours must be a file of this institute, uploaded for this course. */
export async function assertOwnBrochure(tenantId: string, courseKey: string, url: string) {
  const file = brochureFileOf(url);
  if (!file) return;
  const ok = await WebsiteBrochure.exists({ tenantId, courseKey: String(courseKey).toLowerCase(), fileName: file });
  if (!ok) throw new WebsiteContentError('That brochure file was not uploaded for this course. Upload it again.');
}

/**
 * Remove brochure files that no course points to and that were replaced (or uploaded and never
 * saved) more than 24 hours ago. A file a course still points to is never removed.
 */
export async function cleanupBrochures(tenantId: string, now = Date.now()) {
  const cutoff = new Date(now - KEEP_MS);
  const stale: any[] = await WebsiteBrochure.find({
    tenantId, $or: [{ replacedAt: { $ne: null, $lt: cutoff } }, { usedAt: null, createdAt: { $lt: cutoff } }],
  }).lean();
  if (!stale.length) return 0;
  const { WebsiteCourse } = await import('../models/WebsiteBatch');
  const courses: any[] = await WebsiteCourse.find({ tenantId }).select('site.brochureUrl').lean();
  const inUse = new Set(courses.map((c) => brochureFileOf(c.site?.brochureUrl || '')).filter(Boolean));
  let removed = 0;
  for (const b of stale) {
    if (inUse.has(b.fileName)) continue;
    if (b.storage === 'bunny') await bunny.deleteFile(b.path);
    else await fs.promises.unlink(path.join(localRoot(), String(tenantId), b.fileName)).catch(() => undefined);
    await WebsiteBrochure.deleteOne({ _id: b._id });
    removed++;
  }
  return removed;
}

/** The PDF for the public link, or null. */
export async function findBrochure(tenantId: string, fileName: string) {
  if (!FILE_RE.test(fileName)) return null;
  return WebsiteBrochure.findOne({ tenantId, fileName }).lean();
}

export async function openLocalBrochure(tenantId: string, fileName: string): Promise<{ file: string; stream: () => Readable } | null> {
  const file = path.join(localRoot(), String(tenantId), fileName);
  if (!fs.existsSync(file)) return null;
  return { file, stream: () => fs.createReadStream(file) };
}
