import React, { useEffect, useState } from 'react';
import { leadApi } from '../../api';

/**
 * "Where they came from" on the lead page (OpenAI Ads PR C): acquisition channel, campaign, landing
 * page, first/last visit, enquiry time, ChatGPT Ads conversion delivery, and the visitor journey.
 * Shown only for leads that came with website attribution. Never shows click references.
 */
interface Touch { channel?: string; source?: string; medium?: string; campaign?: string; landingUrl?: string; referrer?: string; at?: string }
interface Journey {
  acquisition: null | {
    channel: string; channelLabel?: string; latestChannel?: string; latestChannelLabel?: string; platform?: string | null;
    campaign?: string | null; campaignId?: string | null; firstTouch?: Touch | null; lastTouch?: Touch | null;
    form?: string | null; courseKey?: string | null; adConsent: boolean; consentWithdrawnAt?: string | null;
    enquiryAt?: string | null; lastEnquiryAt?: string | null;
  };
  courseInterest: string[];
  firstVisitAt?: string | null; lastVisitAt?: string | null;
  conversion: null | { status: string; at?: string | null; validateOnly: boolean; attempts?: number; error?: string | null };
  timeline: { at: string; kind: string; text: string }[];
}

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const path = (u?: string) => { if (!u) return '—'; try { const x = new URL(u); return x.pathname + (x.search || ''); } catch { return u; } };
const FORM: Record<string, string> = { website: 'Website enquiry', course: 'Course call-back', 'book-demo': 'Book a demo' };
const CONV: Record<string, string> = {
  pending: 'Queued', processing: 'Sending', retry_scheduled: 'Will retry', delivered: 'Delivered to OpenAI', validated: 'Checked (validation-only)', failed: 'Failed', skipped: 'Not sent',
};
const ICON: Record<string, string> = {
  visit: 'bi-box-arrow-in-right', page_view: 'bi-file-earmark', content_view: 'bi-journal-text', cta_click: 'bi-hand-index', form_start: 'bi-pencil-square',
  otp_request: 'bi-chat-dots', otp_verify: 'bi-shield-check', otp_fail: 'bi-shield-x', form_submit: 'bi-send', form_error: 'bi-exclamation-triangle',
  lead_created: 'bi-person-plus', conversion: 'bi-bullseye', contacted: 'bi-telephone', whatsapp_click: 'bi-whatsapp', call_click: 'bi-telephone-outbound',
};
const SHOWN = 8;

const LeadAttributionCard: React.FC<{ leadId: string }> = ({ leadId }) => {
  const [data, setData] = useState<Journey | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    leadApi.attribution(leadId).then((r: any) => { if (live) setData(r?.data || null); }).catch(() => { if (live) setData(null); });
    return () => { live = false; };
  }, [leadId]);

  const a = data?.acquisition;
  if (!data || !a) return null;
  const items = all ? data.timeline : data.timeline.slice(-SHOWN);
  const row = (label: string, value: React.ReactNode) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '4px 0', borderTop: '1px solid var(--ldv-line, #eef0f4)' }}>
      <span style={{ color: 'var(--ldv-muted, #6b7280)' }}>{label}</span><span style={{ textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
    </div>
  );

  return (
    <section className="ldv-card">
      <div className="ldv-card-head">
        <h3><i className="bi bi-signpost-split" aria-hidden="true" /> Where they came from</h3>
        <span className="ldv-chip">{a.channelLabel || a.channel}</span>
      </div>
      <div style={{ fontSize: '0.88rem' }}>
        {a.platform && row('Advertising platform', a.platform)}
        {row('Campaign', a.campaign || '—')}
        {a.campaignId && row('Campaign id', a.campaignId)}
        {row('Course', a.courseKey || data.courseInterest.join(', ') || '—')}
        {row('Form', FORM[a.form || ''] || a.form || '—')}
        {row('Landing page', <span title={a.lastTouch?.landingUrl || ''}>{path(a.lastTouch?.landingUrl || a.firstTouch?.landingUrl)}</span>)}
        {a.firstTouch?.referrer && row('Came from', a.firstTouch.referrer)}
        {row('First visit', when(data.firstVisitAt || a.firstTouch?.at))}
        {row('Last visit', when(data.lastVisitAt))}
        {row('Enquiry', when(a.enquiryAt))}
        {a.latestChannel && a.latestChannel !== a.channel && row('Latest enquiry via', a.latestChannelLabel || a.latestChannel)}
        {row('Advertising consent', a.consentWithdrawnAt ? `Withdrawn ${when(a.consentWithdrawnAt)}` : a.adConsent ? 'Given' : 'Not given')}
        {data.conversion && row('ChatGPT Ads conversion', `${CONV[data.conversion.status] || data.conversion.status}${data.conversion.at ? ` · ${when(data.conversion.at)}` : ''}`)}
        {data.conversion?.error && row('Delivery note', data.conversion.error)}
      </div>

      {data.timeline.length > 1 && (
        <>
          <h4 style={{ fontSize: '0.85rem', margin: '12px 0 6px' }}>Journey</h4>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: '0.85rem' }}>
            {items.map((t, i) => (
              <li key={`${t.at}-${i}`} style={{ display: 'flex', gap: 8, padding: '3px 0' }}>
                <span style={{ minWidth: 112, color: 'var(--ldv-muted, #6b7280)' }}>{time(t.at)}</span>
                <span><i className={`bi ${ICON[t.kind] || 'bi-dot'}`} aria-hidden="true" /> {t.text}</span>
              </li>
            ))}
          </ol>
          {data.timeline.length > SHOWN && (
            <button type="button" className="ldv-link" onClick={() => setAll(!all)} style={{ background: 'none', border: 0, padding: '4px 0', color: 'var(--ldv-accent, #2563eb)', cursor: 'pointer' }}>
              {all ? 'Show the latest only' : `Show all ${data.timeline.length} steps`}
            </button>
          )}
        </>
      )}
    </section>
  );
};

export default LeadAttributionCard;
