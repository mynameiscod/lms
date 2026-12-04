/**
 * The ONE verify token for the Meta Lead Ads webhook. Meta's verification check, the automatic
 * setup and the Lead Sources screen must all use this, or a token copied from the screen into
 * Meta by hand fails verification (before 2026-12-04 the screen showed a different default).
 */
export function metaLeadVerifyToken(): string {
  return process.env.META_LEAD_VERIFY_TOKEN || process.env.WHATSAPP_VERIFY_TOKEN || 'codebegun_whatsapp_verify';
}
