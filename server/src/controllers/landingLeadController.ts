import { Request, Response } from 'express';
import { submitLandingLead, LandingLeadError } from '../services/landingLeadService';

/** POST /api/v1/public/:tenantSlug/landing-page-leads — see services/landingLeadService.ts. */
export const submitLandingLeadHandler = async (req: Request, res: Response) => {
  try {
    const r = await submitLandingLead(req.params.tenantSlug, req);
    return res.status(r.status).json({
      success: true,
      message: r.isExisting ? 'Thank you! We have your details and will contact you shortly.' : 'Thank you! We will contact you shortly.',
      isExisting: r.isExisting,
      data: { isExisting: r.isExisting, ...(r.test ? { id: 'test', test: true } : {}) },
    });
  } catch (e: any) {
    if (e instanceof LandingLeadError) return res.status(e.status).json({ success: false, message: e.message });
    console.error('[landing-page-leads]', e?.message);
    return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};
