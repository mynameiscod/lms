/**
 * Daily Lab Tracks → Student tasks (2026-12-19): give a lab question to one student or many,
 * see who did it, take it back. LMS students only. See services/labStudentTaskService.
 */
import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../types/express';
import LabStudentTask from '../models/LabStudentTask';
import User from '../models/User';
import Batch from '../models/Batch';
import {
  giveTask, cancelTask, removeStudent, progressFor, TaskError, istNow, windowOf, MAX_TASK_STUDENTS,
} from '../services/labStudentTaskService';

const tid = (req: AuthRequest) => String(req.user?.tenantId || '');
const fail = (res: Response, code: number, message: string) => res.status(code).json({ success: false, message });
const caught = (res: Response, e: any) => (e instanceof TaskError ? fail(res, e.status, e.message) : fail(res, 500, e?.message || 'Something went wrong'));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const summary = (t: any, states?: Map<string, string>) => {
  const counts = { done: 0, pending: 0, missed: 0 };
  states?.forEach((s) => { counts[s as keyof typeof counts]++; });
  return {
    _id: String(t._id), lab: t.lab, contentId: String(t.contentId), title: t.title, date: t.date,
    startTime: t.startTime || null, endTime: t.endTime || null, note: t.note || '', status: t.status,
    emailed: !!t.emailed, createdByName: t.createdByName || '', createdAt: t.createdAt,
    students: t.studentIds.length, ...counts,
    window: t.status === 'active' ? windowOf(t) : null,
  };
};

// GET /lab-tracks/student-tasks?lab=&when=upcoming|past
export const listStudentTasks = async (req: AuthRequest, res: Response) => {
  try {
    const lab = String(req.query.lab || '');
    if (lab !== 'communication' && lab !== 'thinking') return fail(res, 400, 'lab must be communication or thinking');
    const today = istNow().date;
    const past = req.query.when === 'past';
    const rows: any[] = await LabStudentTask.find({
      tenantId: tid(req), lab, date: past ? { $lt: today } : { $gte: today },
    }).sort(past ? { date: -1, createdAt: -1 } : { date: 1, createdAt: 1 }).limit(200).lean();
    const p = await progressFor(rows.filter((r) => r.status === 'active'));
    res.json({ success: true, data: rows.map((r) => summary(r, p.get(String(r._id)))) });
  } catch (e) { caught(res, e); }
};

// GET /lab-tracks/student-tasks/:id — each student and where they stand.
export const getStudentTask = async (req: AuthRequest, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, 'Task not found.');
    const t: any = await LabStudentTask.findOne({ _id: req.params.id, tenantId: tid(req) }).lean();
    if (!t) return fail(res, 404, 'Task not found.');
    const p = t.status === 'active' ? await progressFor([t]) : new Map();
    const states = p.get(String(t._id));
    const users: any[] = await User.find({ _id: { $in: t.studentIds }, tenantId: tid(req) })
      .select('firstName lastName email batchId').populate('batchId', 'name').lean();
    const rank: Record<string, number> = { missed: 0, pending: 1, done: 2 };
    const students = users.map((u) => ({
      _id: String(u._id), name: `${u.firstName || ''} ${u.lastName || ''}`.trim(), email: u.email,
      batchName: u.batchId?.name || '', state: states?.get(String(u._id)) || (t.status === 'cancelled' ? 'cancelled' : 'pending'),
    })).sort((a, b) => (rank[a.state] ?? 3) - (rank[b.state] ?? 3) || a.name.localeCompare(b.name));
    res.json({ success: true, data: { ...summary(t, states), studentsList: students } });
  } catch (e) { caught(res, e); }
};

// POST /lab-tracks/student-tasks  { lab, contentId, date, startTime?, endTime?, studentIds[], note?, email? }
export const createStudentTask = async (req: AuthRequest, res: Response) => {
  try {
    const me: any = req.user?.id ? await User.findById(req.user.id).select('firstName lastName').lean() : null;
    const name = me ? `${me.firstName || ''} ${me.lastName || ''}`.trim() : '';
    const r = await giveTask(tid(req), { id: req.user?.id, name }, req.body || {});
    const parts = [`Given to ${r.given} student${r.given === 1 ? '' : 's'}`];
    if (r.skipped) parts.push(`${r.skipped} left out (not an active student of a batch)`);
    if (req.body?.email) parts.push(`${r.emailed} emailed`);
    res.status(201).json({ success: true, message: `${parts.join(' · ')}.`, data: summary(r.task.toObject()) });
  } catch (e) { caught(res, e); }
};

// DELETE /lab-tracks/student-tasks/:id
export const cancelStudentTask = async (req: AuthRequest, res: Response) => {
  try {
    await cancelTask(tid(req), req.params.id);
    res.json({ success: true, message: 'Task taken back. Students who had not done it no longer see it.' });
  } catch (e) { caught(res, e); }
};

// DELETE /lab-tracks/student-tasks/:id/students/:studentId
export const removeTaskStudent = async (req: AuthRequest, res: Response) => {
  try {
    const t = await removeStudent(tid(req), req.params.id, req.params.studentId);
    res.json({ success: true, message: t.status === 'cancelled' ? 'Removed. Nobody was left, so the task is taken back.' : 'Removed from this task.' });
  } catch (e) { caught(res, e); }
};

// GET /lab-tracks/student-picker?q=  or  ?batchId=  — LMS students to give a task to.
export const studentPicker = async (req: AuthRequest, res: Response) => {
  try {
    const base: any = { tenantId: tid(req), role: 'STUDENT', isActive: true, batchId: { $ne: null } };
    const batchId = String(req.query.batchId || '');
    const q = String(req.query.q || '').trim();
    if (batchId) {
      if (!mongoose.isValidObjectId(batchId)) return res.json({ success: true, data: [] });
      base.batchId = new mongoose.Types.ObjectId(batchId);
    } else if (q.length >= 2) {
      const rx = new RegExp(esc(q), 'i');
      base.$or = [{ firstName: rx }, { lastName: rx }, { email: rx }];
      const parts = q.split(/\s+/).filter(Boolean);
      if (parts.length > 1) base.$or.push({ firstName: new RegExp(esc(parts[0]), 'i'), lastName: new RegExp(esc(parts.slice(1).join(' ')), 'i') });
    } else {
      return res.json({ success: true, data: [] });
    }
    const rows: any[] = await User.find(base).select('firstName lastName email batchId').populate('batchId', 'name')
      .sort({ firstName: 1, lastName: 1 }).limit(batchId ? MAX_TASK_STUDENTS : 30).lean();
    res.json({ success: true, data: rows.map((u) => ({
      _id: String(u._id), name: `${u.firstName || ''} ${u.lastName || ''}`.trim(), email: u.email,
      batchId: u.batchId?._id ? String(u.batchId._id) : '', batchName: u.batchId?.name || '',
    })) });
  } catch (e) { caught(res, e); }
};

// GET /lab-tracks/student-picker/batches — active batches for "open a batch and tick students".
export const pickerBatches = async (req: AuthRequest, res: Response) => {
  try {
    const rows = await Batch.find({ tenantId: tid(req), isActive: true }).select('name').sort({ name: 1 }).lean();
    res.json({ success: true, data: rows.map((b: any) => ({ _id: String(b._id), name: b.name })) });
  } catch (e) { caught(res, e); }
};
