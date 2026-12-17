/**
 * A student's full report on their profile (2026-12-17): the custom-range report from Weekly
 * Reports (same calculation, so the two never disagree), reachable by anyone who can open the
 * student's profile. With no dates it covers "since joining", at most the last 12 months.
 */
import { Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../types';
import User from '../models/User';
import Batch from '../models/Batch';
import { getPeriodReport, periodReportXlsx, periodFileName, PeriodRangeError, MAX_RANGE_DAYS } from '../services/periodReportService';
import { periodReportPdf } from '../services/periodReportPdf';
import { ymd } from '../services/weeklyReportService';

/** The day the student started: the later of account creation and their batch's start, within 12 months. */
export async function joinedFrom(tenantId: string, studentId: string): Promise<string> {
  const u: any = await User.findOne({ _id: studentId, tenantId }).select('createdAt batchId batchJoinedDate').lean();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const floor = new Date(today); floor.setDate(floor.getDate() - (MAX_RANGE_DAYS - 1));
  let start: Date | null = u?.batchJoinedDate ? new Date(u.batchJoinedDate) : u?.createdAt ? new Date(u.createdAt) : null;
  if (u?.batchId) {
    const b: any = await Batch.findById(u.batchId).select('startDate').lean();
    const bs = b?.startDate ? new Date(b.startDate) : null;
    if (bs && bs <= today && (!start || bs > start)) start = bs;
  }
  if (!start || isNaN(+start) || start > today) start = new Date(today.getTime() - 29 * 86_400_000);
  if (start < floor) start = floor;
  return ymd(start);
}

// GET /student-profiles/admin/:userId/full-report?from=&to=[&format=pdf|xlsx]
export const getStudentFullReport = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) return res.status(404).json({ success: false, message: 'Student not found' });
    const tenantId = String(req.tenantId || (req as any).user?.tenantId || '');
    const q = req.query as Record<string, string | undefined>;
    const defaultFrom = await joinedFrom(tenantId, userId);
    const from = q.from || defaultFrom;
    const to = q.to || ymd(new Date());
    const report = await getPeriodReport(tenantId, userId, from, to, 'staff');
    if (!report) return res.status(404).json({ success: false, message: 'Student not found' });
    if (q.format === 'xlsx') {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${periodFileName(report, 'xlsx')}"`);
      return res.send(periodReportXlsx(report));
    }
    if (q.format === 'pdf') {
      const pdf = await periodReportPdf(tenantId, report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${periodFileName(report, 'pdf')}"`);
      return res.send(pdf);
    }
    res.json({ success: true, data: { ...report, range: { from, to, defaultFrom } } });
  } catch (err: any) {
    if (err instanceof PeriodRangeError) return res.status(400).json({ success: false, message: err.message });
    res.status(500).json({ success: false, message: err?.message || 'Failed to build the report' });
  }
};
