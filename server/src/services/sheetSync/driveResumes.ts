/**
 * Resumes in Google Drive for Sheets Sync (2026-12-11). Placement officers asked that the resume
 * column open the file from Drive, showing its name ("Ravi Kumar - Resume.pdf"), not an LMS page.
 *
 * Each student's uploaded resume is copied once into a "Student Resumes" folder in the institute's
 * connected Google account and shared "anyone with the link can view" (owner decision: sheets are
 * forwarded to companies). It is copied again only when the student uploads a new resume, and then
 * into the same Drive file, so links already sent keep working. Anything that cannot reach Drive
 * falls back to the LMS resume link, with the same file name showing.
 */
import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import { DriveResume } from '../../models/DriveResume';
import { GoogleConnection } from '../../models/GoogleConnection';
import * as g from '../googleSheets/googleClient';

export const RESUME_FOLDER_NAME = 'Student Resumes';
const UPLOADS_ROOT = path.resolve(__dirname, '..', '..', '..', 'uploads');
const MIME: Record<string, string> = { '.pdf': 'application/pdf', '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

export interface ResumeStudent { userId: string; fullName: string; resumeUrl?: string }
export interface ResumeLink { text: string; url: string; drive: boolean }

const base = () => (process.env.FRONTEND_URL || '').replace(/\/+$/, '');

/** "/uploads/profiles/x.pdf" when the resume is a file uploaded to the LMS, else null (a link the student typed). */
export function ownUploadPath(resumeUrl?: string): string | null {
  if (!resumeUrl) return null;
  const b = base();
  let p = String(resumeUrl).trim();
  if (b && p.startsWith(b)) p = p.slice(b.length);
  return p.startsWith('/uploads/') && !p.includes('..') ? p.split(/[?#]/)[0] : null;
}

export function resumeFileName(fullName: string, src?: string | null): string {
  const name = String(fullName || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Student';
  const ext = (src && path.extname(src).toLowerCase()) || '.pdf';
  return `${name} - Resume${MIME[ext] ? ext : '.pdf'}`;
}

/** The LMS's own link: the resume page with the student's name in the tab. */
function lmsLink(s: ResumeStudent, src: string | null): ResumeLink {
  const b = base();
  const url = src && b ? `${b}/resume/file?${new URLSearchParams({ src, name: s.fullName }).toString()}` : String(s.resumeUrl);
  return { text: resumeFileName(s.fullName, src), url, drive: false };
}

/** A link the student gave (often already a Drive link): used as it is, with a readable name. */
const givenLink = (s: ResumeStudent): ResumeLink => ({ text: `${String(s.fullName || 'Student').trim()} - Resume`, url: String(s.resumeUrl), drive: /drive\.google\.com|docs\.google\.com/i.test(String(s.resumeUrl)) });

/** Links from Drive copies already made — no calls to Google (preview, Excel download). */
export async function cachedResumeLinks(tenantId: string, students: ResumeStudent[]): Promise<Map<string, ResumeLink>> {
  const out = new Map<string, ResumeLink>();
  const withResume = students.filter((s) => s.resumeUrl);
  if (!withResume.length) return out;
  const conn = await GoogleConnection.findOne({ tenantId }).select('email').lean();
  const docs = conn ? await DriveResume.find({ tenantId, account: conn.email || '', userId: { $in: withResume.map((s) => new mongoose.Types.ObjectId(s.userId)) } }).lean() : [];
  const byUser = new Map(docs.map((d) => [String(d.userId), d]));
  for (const s of withResume) {
    const src = ownUploadPath(s.resumeUrl);
    if (!src) { out.set(s.userId, givenLink(s)); continue; }
    const d = byUser.get(s.userId);
    out.set(s.userId, d && d.src === src ? { text: d.name || resumeFileName(s.fullName, src), url: d.url, drive: true } : lmsLink(s, src));
  }
  return out;
}

async function readUpload(src: string): Promise<Buffer | null> {
  const file = path.resolve(UPLOADS_ROOT, `.${src.replace(/^\/uploads/, '')}`);
  if (!file.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return fs.readFile(file).catch(() => null);
}

async function resumeFolder(tenantId: string, account: string, conn: any): Promise<string> {
  const f = conn.resumeFolder;
  if (f?.id && f.account === account && (await g.driveFileAlive(tenantId, f.id))) return f.id;
  // No folder yet, or it was deleted (its files went with it): a new folder, and every resume is copied again.
  const made = await g.createFolder(tenantId, RESUME_FOLDER_NAME);
  await GoogleConnection.updateOne({ tenantId }, { $set: { resumeFolder: { id: made.id, account } } });
  await DriveResume.deleteMany({ tenantId, account });
  return made.id;
}

export interface DriveResumeResult { links: Map<string, ResumeLink>; onDrive: number; uploaded: number; failed: number; error?: string }

/**
 * Make sure every uploaded resume in this list has an up-to-date Drive copy, and return the links.
 * Never throws: a student whose copy failed gets the LMS link.
 */
export async function syncDriveResumes(tenantId: string, students: ResumeStudent[], concurrency = 4): Promise<DriveResumeResult> {
  const links = await cachedResumeLinks(tenantId, students);
  const res: DriveResumeResult = { links, onDrive: 0, uploaded: 0, failed: 0 };
  const conn: any = await GoogleConnection.findOne({ tenantId }).lean();
  if (!conn) return res;
  const account = conn.email || '';
  const todo = students.filter((s) => ownUploadPath(s.resumeUrl));
  if (!todo.length) return res;
  let folderId = '';
  try { folderId = await resumeFolder(tenantId, account, conn); } catch (e: any) {
    res.failed = todo.length; res.error = `Resumes could not be put in Google Drive: ${String(e?.message || e).slice(0, 200)}`;
    return res;
  }
  const docs = await DriveResume.find({ tenantId, account, userId: { $in: todo.map((s) => new mongoose.Types.ObjectId(s.userId)) } });
  const byUser = new Map(docs.map((d) => [String(d.userId), d]));

  const one = async (s: ResumeStudent) => {
    const src = ownUploadPath(s.resumeUrl)!;
    const name = resumeFileName(s.fullName, src);
    const doc = byUser.get(s.userId);
    try {
      if (doc && doc.src === src) {
        // Same resume: only the name may have changed (the student's name was corrected).
        if (doc.name !== name) {
          const f = await g.renameFile(tenantId, doc.fileId, name).catch((e) => { if (e instanceof g.GoogleError && e.status === 404) return null; throw e; });
          if (!f) { await DriveResume.deleteOne({ _id: doc._id }); byUser.delete(s.userId); return one(s); } // removed in Drive: copy again
          doc.name = f.name || name; doc.url = f.url; await doc.save();
        }
        links.set(s.userId, { text: doc.name, url: doc.url, drive: true }); res.onDrive++;
        return;
      }
      const data = await readUpload(src);
      if (!data) throw new Error('the resume file is missing on the server');
      const mime = MIME[path.extname(src).toLowerCase()] || 'application/pdf';
      let f: g.DriveFile | null = null;
      if (doc) f = await g.replaceFile(tenantId, doc.fileId, name, mime, data).catch((e) => { if (e instanceof g.GoogleError && e.status === 404) return null; throw e; });
      if (!f) {
        f = await g.uploadFile(tenantId, folderId, name, mime, data);
        await g.anyoneWithLinkCanView(tenantId, f.id);
      }
      await DriveResume.updateOne(
        { tenantId, account, userId: new mongoose.Types.ObjectId(s.userId) },
        { $set: { src, fileId: f.id, url: f.url, name: f.name || name, uploadedAt: new Date() } },
        { upsert: true },
      );
      links.set(s.userId, { text: f.name || name, url: f.url, drive: true }); res.onDrive++; res.uploaded++;
    } catch (e: any) {
      links.set(s.userId, lmsLink(s, src));
      res.failed++;
      if (!res.error) res.error = `${res.failed === 1 ? 'A resume' : 'Some resumes'} could not be put in Google Drive (${String(e?.message || e).slice(0, 160)}); those rows link to the LMS copy.`;
    }
  };

  const queue = [...todo];
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, async () => { for (let s = queue.shift(); s; s = queue.shift()) await one(s); }));
  if (res.failed > 1 && res.error) res.error = res.error.replace(/^Some resumes/, `${res.failed} resumes`);
  return res;
}
