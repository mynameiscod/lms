/**
 * Click heatmap (visitor tracking, phase 4). The tracker sends each click's position as x, y = % of the
 * page's width and full height. The heatmap groups them into 1% cells for one page and device; the
 * page draws the cells over a full-page screenshot staff upload for that page and device (the website
 * has no staging server to capture one from). Test-key data never counts.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { WebEvent, WebHeatmapShot } from '../../models/WebTracking';
import { rangeOf } from './reports';

// Private: never served by /uploads (dot-folder); read only through the logged-in API.
export const SHOT_DIR = path.join(__dirname, '..', '..', '..', 'uploads', '.private', 'website-heatmaps');
export const SHOT_TYPES: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
export const MAX_SHOT_BYTES = 10 * 1024 * 1024;
const CLICKS = ['click', 'whatsapp_click', 'call_click', 'download'];

const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
export const cleanPagePath = (v: unknown) => (typeof v === 'string' && v.startsWith('/') ? v.trim().slice(0, 300) : '');
export const cleanDevice = (v: unknown) => (typeof v === 'string' && /^[a-z]{2,20}$/.test(v) ? v : '');

export async function heatmapPoints(tenantId: any, f: { path: string; device: string; from?: string; to?: string }) {
  const r = rangeOf(f.from, f.to);
  const match: Record<string, any> = {
    tenantId: oid(tenantId), test: { $ne: true }, type: { $in: CLICKS }, path: f.path, ts: { $gte: r.start, $lte: r.end },
    'props.x': { $type: 'number' }, 'props.y': { $type: 'number' },
  };
  if (f.device) match.deviceType = f.device;
  const [cells, labels, total] = await Promise.all([
    WebEvent.aggregate([
      { $match: match },
      { $group: { _id: { x: { $round: ['$props.x', 0] }, y: { $round: ['$props.y', 0] } }, n: { $sum: 1 } } },
      { $sort: { n: -1 } }, { $limit: 3000 },
    ]),
    WebEvent.aggregate([
      { $match: match },
      { $group: { _id: { $ifNull: ['$props.label', '$type'] }, n: { $sum: 1 }, x: { $avg: '$props.x' }, y: { $avg: '$props.y' } } },
      { $sort: { n: -1 } }, { $limit: 10 },
    ]),
    WebEvent.countDocuments(match),
  ]);
  const shot: any = await WebHeatmapShot.findOne({ tenantId: oid(tenantId), path: f.path, deviceType: f.device || 'desktop' }).lean();
  return {
    range: { from: r.fromDay, to: r.toDay, clipped: r.clipped },
    path: f.path, device: f.device, total,
    cells: cells.map((c: any) => ({ x: c._id.x, y: c._id.y, n: c.n })),
    labels: labels.map((l: any) => ({ label: String(l._id), clicks: l.n, x: Math.round(l.x * 10) / 10, y: Math.round(l.y * 10) / 10 })),
    shot: shot ? { id: String(shot._id), updatedAt: shot.updatedAt } : null,
  };
}

/** Pages with positioned clicks (last 92 days), for the picker, with the screenshots already uploaded. */
export async function heatmapPages(tenantId: any) {
  const since = new Date(Date.now() - 92 * 86_400_000);
  const [pages, shots] = await Promise.all([
    WebEvent.aggregate([
      { $match: { tenantId: oid(tenantId), test: { $ne: true }, type: { $in: CLICKS }, ts: { $gte: since }, 'props.x': { $type: 'number' } } },
      { $group: { _id: '$path', clicks: { $sum: 1 } } }, { $sort: { clicks: -1 } }, { $limit: 200 },
    ]),
    WebHeatmapShot.find({ tenantId: oid(tenantId) }).select('path deviceType updatedAt').lean(),
  ]);
  return {
    pages: pages.map((p: any) => ({ path: p._id, clicks: p.clicks })),
    shots: shots.map((s: any) => ({ id: String(s._id), path: s.path, device: s.deviceType, updatedAt: s.updatedAt })),
  };
}

/** Save (or replace) the screenshot for a page and device. */
export async function saveShot(tenantId: any, userId: any, p: string, device: string, file: { buffer: Buffer; mimetype: string; size: number }) {
  const ext = SHOT_TYPES[file.mimetype];
  if (!ext) throw Object.assign(new Error('Upload a PNG, JPG or WebP image'), { status: 400 });
  if (file.size > MAX_SHOT_BYTES) throw Object.assign(new Error('The image must be 10 MB or smaller'), { status: 413 });
  const dir = path.join(SHOT_DIR, String(tenantId));
  fs.mkdirSync(dir, { recursive: true });
  const name = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(dir, name), file.buffer);
  const old: any = await WebHeatmapShot.findOne({ tenantId: oid(tenantId), path: p, deviceType: device }).lean();
  const doc = await WebHeatmapShot.findOneAndUpdate(
    { tenantId: oid(tenantId), path: p, deviceType: device },
    { $set: { file: name, mime: file.mimetype, size: file.size, uploadedBy: userId ? oid(userId) : undefined } },
    { upsert: true, new: true },
  );
  if (old?.file && old.file !== name) fs.rm(path.join(dir, old.file), { force: true }, () => undefined);
  return doc;
}

export async function shotFile(tenantId: any, id: string): Promise<{ file: string; mime: string } | null> {
  if (!mongoose.isValidObjectId(id)) return null;
  const s: any = await WebHeatmapShot.findOne({ _id: id, tenantId: oid(tenantId) }).lean();
  if (!s) return null;
  const file = path.join(SHOT_DIR, String(tenantId), path.basename(s.file));
  return fs.existsSync(file) ? { file, mime: s.mime } : null;
}

export async function deleteShot(tenantId: any, id: string): Promise<boolean> {
  if (!mongoose.isValidObjectId(id)) return false;
  const s: any = await WebHeatmapShot.findOneAndDelete({ _id: id, tenantId: oid(tenantId) }).lean();
  if (!s) return false;
  fs.rm(path.join(SHOT_DIR, String(tenantId), path.basename(s.file)), { force: true }, () => undefined);
  return true;
}
