import { Response } from 'express';
import mongoose from 'mongoose';
import FollowUpReminder, { REAL_FOLLOW_UP } from '../models/FollowUpReminder';
import Lead from '../models/Lead';
import { validCallOutcomeCodes } from '../services/leadPicklistService';
import { closeOpenFollowUps, OPEN_FOLLOW_UP_STATUSES, REPLACED_NOTE, CLOSED_WITH_DONE_NOTE } from '../services/leadFollowUpService';
import User from '../models/User';
import { AuthenticatedRequest } from '../types';

// ===================== CREATE FOLLOW-UP =====================

export const createFollowUp = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, userId } = req;
    const { 
      leadId, type, title, description, scheduledAt, reminderAt,
      meetingLink, meetingLocation, meetingDuration, priority, assignedTo 
    } = req.body;

    // Validate lead exists
    const lead = await Lead.findOne({ _id: leadId, tenantId });
    if (!lead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    const followUp = new FollowUpReminder({
      tenantId,
      leadId,
      assignedTo: assignedTo || lead.assignedTo || userId,
      type,
      title,
      description,
      scheduledAt: new Date(scheduledAt),
      reminderAt: reminderAt ? new Date(reminderAt) : undefined,
      meetingLink,
      meetingLocation,
      meetingDuration,
      priority: priority || 'medium',
      createdBy: userId
    });

    await followUp.save();

    // The new follow-up replaces the lead's older open ones: one next step per lead.
    await closeOpenFollowUps(tenantId, lead._id, followUp._id, REPLACED_NOTE);
    lead.nextFollowUp = new Date(scheduledAt);

    // Add activity to lead
    lead.activities.push({
      type: 'note',
      description: `Follow-up scheduled: ${title} for ${new Date(scheduledAt).toLocaleString()}`,
      createdBy: new mongoose.Types.ObjectId(userId as string),
      createdAt: new Date()
    });
    await lead.save();

    res.status(201).json({
      success: true,
      message: 'Follow-up created',
      data: followUp
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== GET MY FOLLOW-UPS =====================

export const getMyFollowUps = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, userId } = req;
    const { status, type, date, page = 1, limit = 20 } = req.query;

    const query: any = { tenantId, assignedTo: userId };

    if (status) query.status = status;
    if (type) query.type = type;
    
    if (date) {
      const startOfDay = new Date(date as string);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date as string);
      endOfDay.setHours(23, 59, 59, 999);
      query.scheduledAt = { $gte: startOfDay, $lte: endOfDay };
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [followUps, total] = await Promise.all([
      FollowUpReminder.find(query)
        .populate('leadId', 'name phone email')
        .sort({ scheduledAt: 1 })
        .skip(skip)
        .limit(Number(limit)),
      FollowUpReminder.countDocuments(query)
    ]);

    res.json({
      success: true,
      message: 'Follow-ups retrieved',
      data: followUps,
      pagination: { total, page: Number(page), limit: Number(limit), totalPages: Math.ceil(total / Number(limit)) }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== GET TODAY'S FOLLOW-UPS (DASHBOARD) =====================

export const getTodayFollowUps = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, userId } = req;
    const { assignedTo } = req.query;

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const query: any = {
      tenantId,
      scheduledAt: { $gte: startOfDay, $lte: endOfDay },
      status: { $in: ['scheduled', 'pending'] }
    };

    if (assignedTo) {
      query.assignedTo = assignedTo;
    }

    const followUps = await FollowUpReminder.find(query)
      .populate('leadId', 'name phone email stageId')
      .populate('assignedTo', 'firstName lastName')
      .sort({ scheduledAt: 1 });

    // Group by type
    const grouped = {
      calls: followUps.filter(f => f.type === 'call'),
      one_on_ones: followUps.filter(f => f.type === 'one_on_one'),
      whatsapp: followUps.filter(f => f.type === 'whatsapp'),
      other: followUps.filter(f => !['call', 'one_on_one', 'whatsapp'].includes(f.type))
    };

    res.json({
      success: true,
      message: 'Today\'s follow-ups retrieved',
      data: {
        all: followUps,
        grouped,
        counts: {
          total: followUps.length,
          calls: grouped.calls.length,
          one_on_ones: grouped.one_on_ones.length,
          whatsapp: grouped.whatsapp.length
        }
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== GET OVERDUE FOLLOW-UPS =====================

export const getOverdueFollowUps = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId } = req;
    const { assignedTo } = req.query;

    const query: any = {
      tenantId,
      scheduledAt: { $lt: new Date() },
      status: { $in: ['scheduled', 'pending'] }
    };

    if (assignedTo) {
      query.assignedTo = assignedTo;
    }

    const followUps = await FollowUpReminder.find(query)
      .populate('leadId', 'name phone email')
      .populate('assignedTo', 'firstName lastName')
      .sort({ scheduledAt: 1 });

    res.json({
      success: true,
      message: 'Overdue follow-ups retrieved',
      data: followUps
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== COMPLETE FOLLOW-UP =====================

/**
 * After a follow-up is closed, move the lead's `nextFollowUp` on to its next open follow-up
 * (or clear it). Only touches the date when it pointed at the closed follow-up or is already
 * past — a date a counsellor typed by hand for the future is left alone. Without this, every
 * completed follow-up stayed "overdue" on the lead forever.
 */
async function refreshNextFollowUp(lead: any, closed: { _id: any; scheduledAt?: Date }, alsoClosed: Date[] = []) {
  const current = lead.nextFollowUp ? new Date(lead.nextFollowUp).getTime() : null;
  if (current === null) return;
  const closedTimes = [closed.scheduledAt, ...alsoClosed].filter(Boolean).map(d => new Date(d as Date).getTime());
  const pointsAtClosed = closedTimes.some(t => Math.abs(current - t) < 60_000);
  if (!pointsAtClosed && current > Date.now()) return;
  const next = await FollowUpReminder.findOne({
    tenantId: lead.tenantId,
    leadId: lead._id,
    _id: { $ne: closed._id },
    status: { $in: OPEN_FOLLOW_UP_STATUSES },
    ...REAL_FOLLOW_UP, // an automatic to-do is not the next follow-up
  }).sort({ scheduledAt: 1 }).select('scheduledAt').lean() as any;
  lead.nextFollowUp = next?.scheduledAt || undefined;
}

export const completeFollowUp = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, userId } = req;
    const { id } = req.params;
    const { outcome, notes, nextAction, callOutcome, callDuration, recordingUrl } = req.body;

    const followUp = await FollowUpReminder.findOne({ _id: id, tenantId });
    if (!followUp) {
      return res.status(404).json({ success: false, message: 'Follow-up not found' });
    }

    followUp.status = 'completed';
    followUp.completedAt = new Date();
    followUp.outcome = outcome;
    followUp.notes = notes;
    followUp.nextAction = nextAction;
    await followUp.save();
    // Done means nothing is left to follow up on this lead; a next step is scheduled afresh.
    const alsoClosed = await closeOpenFollowUps(tenantId, followUp.leadId, followUp._id, CLOSED_WITH_DONE_NOTE);

    // Add activity to lead
    const lead = await Lead.findOne({ _id: followUp.leadId, tenantId });
    if (lead) {
      /*
       * Marking a follow-up done is not a call (or a WhatsApp, or an email). "Mark this follow-up
       * done" on the lead page and the calendar send no call details, and logging them as a call
       * raised the lead's call count and its "last contacted" for a call nobody made. The contact
       * type is kept only when the call itself comes with it (an outcome, a duration or a recording);
       * otherwise the completion is a note on the timeline.
       */
      const hasCallDetails = !!(callOutcome || callDuration || recordingUrl);
      const activityType = !hasCallDetails ? 'note'
        : followUp.type === 'call' ? 'call'
        : followUp.type === 'whatsapp' ? 'whatsapp'
        : followUp.type === 'email' ? 'email' : 'note';

      lead.activities.push({
        type: activityType,
        description: `${hasCallDetails ? '' : '✅ Follow-up done: '}${followUp.type === 'one_on_one' ? '1-on-1 Meeting' : followUp.title}${hasCallDetails ? ' completed' : ''}.${outcome && outcome !== 'done' ? ` Outcome: ${outcome}.` : ''}${notes ? ' Notes: ' + notes : ''}`,
        createdBy: new mongoose.Types.ObjectId(userId as string),
        createdAt: new Date(),
        // An unknown outcome would fail schema validation and lose the whole completion.
        callOutcome: callOutcome && (await validCallOutcomeCodes(String(tenantId))).has(callOutcome) ? callOutcome : undefined,
        callDuration: callDuration,
        recordingUrl: recordingUrl
      });
      if (['call', 'whatsapp', 'email'].includes(activityType)) lead.lastContactedAt = new Date();
      const logged = (lead.activities as any)[lead.activities.length - 1];
      if (activityType === 'call' && logged?.callOutcome) lead.lastCallOutcome = logged.callOutcome;
      await refreshNextFollowUp(lead, followUp, alsoClosed);
      await lead.save();
    }

    res.json({
      success: true,
      message: 'Follow-up completed',
      data: followUp
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== RESCHEDULE FOLLOW-UP =====================

export const rescheduleFollowUp = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, userId } = req;
    const { id } = req.params;
    const { scheduledAt, reason } = req.body;

    const followUp = await FollowUpReminder.findOne({ _id: id, tenantId });
    if (!followUp) {
      return res.status(404).json({ success: false, message: 'Follow-up not found' });
    }

    followUp.rescheduledFrom = followUp.scheduledAt;
    followUp.scheduledAt = new Date(scheduledAt);
    followUp.rescheduledReason = reason;
    followUp.rescheduleCount += 1;
    followUp.status = 'scheduled';
    followUp.reminderSent = false;
    await followUp.save();

    // Update lead activity
    const lead = await Lead.findById(followUp.leadId);
    if (lead) {
      lead.activities.push({
        type: 'note',
        description: `Follow-up rescheduled to ${new Date(scheduledAt).toLocaleString()}. Reason: ${reason || 'N/A'}`,
        createdBy: new mongoose.Types.ObjectId(userId as string),
        createdAt: new Date()
      });
      lead.nextFollowUp = new Date(scheduledAt);
      await lead.save();
    }

    res.json({
      success: true,
      message: 'Follow-up rescheduled',
      data: followUp
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== GET LEAD FOLLOW-UPS =====================

export const getLeadFollowUps = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId } = req;
    const { leadId } = req.params;

    const followUps = await FollowUpReminder.find({ tenantId, leadId })
      .populate('assignedTo', 'firstName lastName')
      .populate('createdBy', 'firstName lastName')
      .sort({ scheduledAt: -1 });

    res.json({
      success: true,
      message: 'Lead follow-ups retrieved',
      data: followUps
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== DELETE FOLLOW-UP =====================

export const deleteFollowUp = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId } = req;
    const { id } = req.params;

    const followUp = await FollowUpReminder.findOneAndDelete({ _id: id, tenantId });
    if (!followUp) {
      return res.status(404).json({ success: false, message: 'Follow-up not found' });
    }

    // Mongoose types this as ModifyResult; at runtime it is the document. Handle both.
    const removed: any = (followUp as any)?.leadId ? followUp : (followUp as any)?.value;
    if (!removed) return res.json({ success: true, message: 'Follow-up deleted' });
    const lead = await Lead.findOne({ _id: removed.leadId, tenantId });
    if (lead) {
      const before = lead.nextFollowUp?.getTime();
      await refreshNextFollowUp(lead, removed);
      if (lead.nextFollowUp?.getTime() !== before) {
        await Lead.updateOne({ _id: lead._id }, lead.nextFollowUp ? { $set: { nextFollowUp: lead.nextFollowUp } } : { $unset: { nextFollowUp: 1 } });
      }
    }

    res.json({
      success: true,
      message: 'Follow-up deleted'
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== GET FOLLOW-UP CALENDAR =====================

export const getFollowUpCalendar = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId } = req;
    const { startDate, endDate, assignedTo } = req.query;

    const query: any = {
      tenantId,
      scheduledAt: {
        $gte: new Date(startDate as string),
        $lte: new Date(endDate as string)
      }
    };

    if (assignedTo) {
      query.assignedTo = assignedTo;
    }

    const followUps = await FollowUpReminder.find(query)
      .populate('leadId', 'name phone')
      .populate('assignedTo', 'firstName lastName')
      .sort({ scheduledAt: 1 });

    // Group by date for calendar view
    const calendar: Record<string, any[]> = {};
    followUps.forEach(f => {
      const dateKey = f.scheduledAt.toISOString().split('T')[0];
      if (!calendar[dateKey]) {
        calendar[dateKey] = [];
      }
      calendar[dateKey].push(f);
    });

    res.json({
      success: true,
      message: 'Calendar data retrieved',
      data: { calendar, events: followUps }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== MARK AS MISSED =====================

export const markAsMissed = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, userId } = req;
    const { id } = req.params;
    const { reason } = req.body;

    const followUp = await FollowUpReminder.findOne({ _id: id, tenantId });
    if (!followUp) {
      return res.status(404).json({ success: false, message: 'Follow-up not found' });
    }

    followUp.status = 'missed';
    followUp.notes = reason || 'No response/Not available';
    await followUp.save();

    // Add activity to lead
    const lead = await Lead.findById(followUp.leadId);
    if (lead) {
      lead.activities.push({
        type: 'note',
        description: `Follow-up missed: ${followUp.title}. Reason: ${reason || 'No response'}`,
        createdBy: new mongoose.Types.ObjectId(userId as string),
        createdAt: new Date()
      });
      await lead.save();
    }

    res.json({
      success: true,
      message: 'Follow-up marked as missed',
      data: followUp
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== QUICK SCHEDULE (CALL AGAIN, FOLLOW UP TOMORROW, ETC) =====================

export const quickSchedule = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, userId } = req;
    const { leadId, quickType } = req.body;

    // Validate lead
    const lead = await Lead.findOne({ _id: leadId, tenantId });
    if (!lead) {
      return res.status(404).json({ success: false, message: 'Lead not found' });
    }

    let scheduledAt: Date;
    let title: string;
    let type: string = 'call';

    switch (quickType) {
      case 'call_in_30_min':
        scheduledAt = new Date(Date.now() + 30 * 60 * 1000);
        title = 'Call back in 30 minutes';
        break;
      case 'call_in_1_hour':
        scheduledAt = new Date(Date.now() + 60 * 60 * 1000);
        title = 'Call back in 1 hour';
        break;
      case 'call_tomorrow_morning':
        scheduledAt = new Date();
        scheduledAt.setDate(scheduledAt.getDate() + 1);
        scheduledAt.setHours(10, 0, 0, 0);
        title = 'Call tomorrow morning';
        break;
      case 'call_tomorrow_afternoon':
        scheduledAt = new Date();
        scheduledAt.setDate(scheduledAt.getDate() + 1);
        scheduledAt.setHours(14, 0, 0, 0);
        title = 'Call tomorrow afternoon';
        break;
      case 'whatsapp_later':
        scheduledAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
        title = 'Send WhatsApp message';
        type = 'whatsapp';
        break;
      default:
        return res.status(400).json({ success: false, message: 'Invalid quick type' });
    }

    const followUp = new FollowUpReminder({
      tenantId,
      leadId,
      assignedTo: lead.assignedTo || userId,
      type,
      title,
      scheduledAt,
      priority: 'high',
      createdBy: userId
    });

    await followUp.save();
    await closeOpenFollowUps(tenantId, lead._id, followUp._id, REPLACED_NOTE);

    // Update lead
    lead.nextFollowUp = scheduledAt;
    lead.activities.push({
      type: 'note',
      description: `Quick follow-up scheduled: ${title}`,
      createdBy: new mongoose.Types.ObjectId(userId as string),
      createdAt: new Date()
    });
    await lead.save();

    res.status(201).json({
      success: true,
      message: 'Quick follow-up scheduled',
      data: followUp
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// ===================== TEAM ACTIVITY STATS =====================

export const getTeamActivityStats = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId } = req;
    const { date, startDate, endDate } = req.query;

    let start: Date, end: Date;
    if (startDate && endDate) {
      start = new Date(startDate as string); start.setHours(0, 0, 0, 0);
      end   = new Date(endDate as string);   end.setHours(23, 59, 59, 999);
    } else {
      const d = date ? new Date(date as string) : new Date();
      start = new Date(d); start.setHours(0, 0, 0, 0);
      end   = new Date(d); end.setHours(23, 59, 59, 999);
    }

    const tid = new mongoose.Types.ObjectId(String(tenantId));

    // Completed follow-ups grouped by user + type
    const completedRaw = await FollowUpReminder.aggregate([
      { $match: { tenantId: tid, status: 'completed', completedAt: { $gte: start, $lte: end } } },
      { $group: { _id: { user: '$assignedTo', type: '$type' }, count: { $sum: 1 } } }
    ]);

    // Scheduled/pending for the same period (still to do)
    const scheduledRaw = await FollowUpReminder.aggregate([
      { $match: { tenantId: tid, status: { $in: ['scheduled', 'pending'] }, scheduledAt: { $gte: start, $lte: end } } },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } }
    ]);

    // Missed in period
    const missedRaw = await FollowUpReminder.aggregate([
      { $match: { tenantId: tid, status: 'missed', scheduledAt: { $gte: start, $lte: end } } },
      { $group: { _id: '$assignedTo', count: { $sum: 1 } } }
    ]);

    // Fetch user details for all referenced users
    const userIds = [...new Set(completedRaw.map((r: any) => r._id.user?.toString()).filter(Boolean))];
    const usersData = await User.find({ _id: { $in: userIds } }).select('firstName lastName email').lean();
    const userMap: Record<string, any> = {};
    (usersData as any[]).forEach((u: any) => { userMap[u._id.toString()] = u; });

    const scheduledMap: Record<string, number> = {};
    scheduledRaw.forEach((s: any) => { if (s._id) scheduledMap[String(s._id)] = s.count; });

    const missedMap: Record<string, number> = {};
    missedRaw.forEach((s: any) => { if (s._id) missedMap[String(s._id)] = s.count; });

    // Aggregate by user
    const byUser: Record<string, { calls: number; whatsapp: number; email: number; other: number; total: number }> = {};
    completedRaw.forEach((r: any) => {
      const uid = r._id.user?.toString();
      if (!uid) return;
      if (!byUser[uid]) byUser[uid] = { calls: 0, whatsapp: 0, email: 0, other: 0, total: 0 };
      const t = r._id.type;
      byUser[uid].total += r.count;
      if (t === 'call')            byUser[uid].calls    += r.count;
      else if (t === 'whatsapp')   byUser[uid].whatsapp += r.count;
      else if (t === 'email')      byUser[uid].email    += r.count;
      else                         byUser[uid].other    += r.count;
    });

    const userStats = Object.entries(byUser).map(([uid, s]) => {
      const u = userMap[uid];
      return {
        userId: uid,
        name: u ? `${u.firstName} ${u.lastName}`.trim() : 'Unknown',
        email: u?.email || '',
        completedTotal: s.total,
        calls: s.calls,
        whatsapp: s.whatsapp,
        emails: s.email,
        other: s.other,
        scheduledToday: scheduledMap[uid] || 0,
        missed: missedMap[uid] || 0
      };
    }).sort((a, b) => b.completedTotal - a.completedTotal);

    const teamTotal = {
      completed:  userStats.reduce((s, u) => s + u.completedTotal, 0),
      calls:      userStats.reduce((s, u) => s + u.calls, 0),
      whatsapp:   userStats.reduce((s, u) => s + u.whatsapp, 0),
      emails:     userStats.reduce((s, u) => s + u.emails, 0),
      scheduled:  Object.values(scheduledMap).reduce((s, c) => s + c, 0),
      missed:     Object.values(missedMap).reduce((s, c) => s + c, 0)
    };

    res.json({
      success: true,
      data: { users: userStats, teamTotal, dateRange: { start, end } }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
