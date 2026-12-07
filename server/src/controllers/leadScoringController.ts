import { listCounsellors } from '../services/leadCounsellorService';
import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import LeadScoringConfig from '../models/LeadScoringConfig';
import { rescoreAllLeads } from '../services/leadScoringService';
import { rulesOf, offeredCourseNames, forgetPrioritySettings, prioritySettings } from '../services/leadPriority/applyPriority';
import { decidePriority, DEFAULT_PRIORITY_RULES } from '../services/leadPriority/priorityRules';

/** The priority rules as sent by the page: years 1990–2100, at most 10 each; course names, at most 60. */
function cleanRules(r: any) {
  if (!r || typeof r !== 'object') return undefined;
  const years = (a: any) => [...new Set((Array.isArray(a) ? a : []).map(Number).filter((n) => Number.isInteger(n) && n > 1990 && n < 2100))].slice(0, 10).sort();
  const names: string[] = [...new Set<string>((Array.isArray(r.courseNames) ? r.courseNames : []).map((x: any) => String(x || '').trim().slice(0, 60)).filter(Boolean))].slice(0, 60);
  const hotYears = years(r.hotYears); const warmYears = years(r.warmYears).filter((y) => !hotYears.includes(y));
  return { hotYears, warmYears, courseNames: names };
}
import User from '../models/User';

// GET /lead-scoring/config
export const getConfig = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    let config = await LeadScoringConfig.findOne({ tenantId: req.tenantId })
      .populate('roundRobinMembers', 'firstName lastName email')
      .populate('fallbackMembers', 'firstName lastName email')
      .populate('assignmentRules.assignToMembers', 'firstName lastName email');

    if (!config) {
      // Return default empty config
      config = new LeadScoringConfig({
        tenantId: req.tenantId,
        isActive: false,
        scoringRules: [],
        qualificationRules: [],
        assignmentMode: 'none',
        roundRobinMembers: [],
        assignmentRules: [],
        fallbackMembers: [],
        createdBy: req.userId
      });
    }

    const rules = rulesOf(config);
    const offered = await offeredCourseNames(req.tenantId, []);
    res.json({ success: true, data: { ...config.toObject(), priorityRules: rules, priorityDefaults: DEFAULT_PRIORITY_RULES, offeredCourses: offered.courses } });
  } catch (err: any) {
    console.error('[LEAD-SCORING] Error fetching config:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /lead-scoring/config
export const updateConfig = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const {
      isActive,
      scoringRules,
      hotThreshold,
      warmThreshold,
      qualificationRules,
      assignmentMode,
      roundRobinMembers,
      assignmentRules,
      fallbackMembers,
      priorityRules
    } = req.body;
    const rules = cleanRules(priorityRules);
    if (rules && !rules.hotYears.length) {
      res.status(400).json({ success: false, message: 'Add at least one Hot passout year.' });
      return;
    }

    const config = await LeadScoringConfig.findOneAndUpdate(
      { tenantId: req.tenantId },
      {
        $set: {
          isActive,
          scoringRules,
          hotThreshold,
          warmThreshold,
          qualificationRules,
          assignmentMode,
          roundRobinMembers,
          assignmentRules,
          fallbackMembers,
          ...(rules ? { priorityRules: rules } : {}),
          createdBy: req.userId
        }
      },
      { new: true, upsert: true }
    )
      .populate('roundRobinMembers', 'firstName lastName email')
      .populate('fallbackMembers', 'firstName lastName email')
      .populate('assignmentRules.assignToMembers', 'firstName lastName email');

    forgetPrioritySettings(req.tenantId);
    res.json({ success: true, data: { ...(config as any).toObject(), priorityRules: rulesOf(config), priorityDefaults: DEFAULT_PRIORITY_RULES, offeredCourses: (await offeredCourseNames(req.tenantId, [])).courses } });
  } catch (err: any) {
    console.error('[LEAD-SCORING] Error updating config:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// GET /lead-scoring/team-members
export const getTeamMembers = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    // Same rule as every lead screen: admins + staff with a BDM role.
    const users = await listCounsellors(String(req.tenantId));
    res.json({ success: true, data: users });
  } catch (err: any) {
    console.error('[LEAD-SCORING] Error fetching team members:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /lead-scoring/rescore-all
export const rescoreAll = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    // { apply: false } = preview: counts what would change and writes nothing.
    const apply = req.body?.apply !== false;
    const result = await rescoreAllLeads(req.tenantId as any, { apply });
    const s = result.summary;
    res.json({
      success: true,
      data: { ...result, applied: apply && s.active },
      message: !s.active ? 'Lead Scoring is switched off — nothing was changed.'
        : `${apply ? 'Re-scored' : 'Would re-score'} ${s.checked} leads: ${s.changed} ${apply ? 'changed' : 'would change'} priority${s.manual ? `, ${s.manual} set by hand left alone` : ''}.`,
    });
  } catch (err: any) {
    console.error('[LEAD-SCORING] Error rescoring leads:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
};

// POST /lead-scoring/try { passoutYear, qualification, course } — what priority such a lead would get.
export const tryRules = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const b = req.body || {};
    const s = await prioritySettings(req.tenantId);
    const rules = cleanRules(b.rules) || s.rules;
    const offered = rules === s.rules ? s.offered : (await offeredCourseNames(req.tenantId, rules.courseNames)).names;
    const lead = {
      customFields: { passoutYear: String(b.passoutYear || '').slice(0, 20), qualification: String(b.qualification || '').slice(0, 120) },
      courseInterest: b.course ? [String(b.course).slice(0, 120)] : [],
    };
    res.json({ success: true, data: decidePriority(lead, rules, offered) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};
