import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { leadSourceConfigApi, metaLeadsApi } from '../../api/index';
import LinesTextarea from '../../components/common/LinesTextarea';

// ─── Types ───────────────────────────────────────────────────────────────────

interface AutoActions {
  sendWhatsAppWelcome: boolean;
  whatsAppWelcomeTemplate: string;
  defaultPriority: 'hot' | 'warm' | 'cold';
  autoAssign: boolean;
  notifyAdminOnNewLead: boolean;
}

interface SourceStats {
  lastLeadAt: string | null;
  leadsThisMonth: number;
  leadsTotal: number;
}

interface MetaSyncStatus {
  status?: string; lastAttemptAt?: string; lastSuccessAt?: string; lastError?: string;
  webhookStatus?: string; webhookError?: string; tokenExpiresAt?: string;
  /** Automatic sync has not worked for 15+ minutes: new leads may be waiting at Meta. */
  stale?: boolean;
}
interface SourceCard {
  sync?: MetaSyncStatus | null;
  isConnected: boolean;
  config: Record<string, any>;
  autoActions: AutoActions;
  stats: SourceStats;
}

interface SourceConfig {
  _id?: string;
  metaAds: SourceCard;
  whatsApp: SourceCard;
  websiteForm: SourceCard;
  googleSheet: SourceCard;
  walkin: SourceCard;
  referral: SourceCard;
  googleAds: SourceCard;
  thirdParty: Array<{
    _id?: string;
    name: string;
    apiKey: string;
    webhookUrl?: string;
    fieldMapping: Record<string, string>;
    isActive: boolean;
    stats: SourceStats;
  }>;
}

type SourceKey = 'metaAds' | 'whatsApp' | 'websiteForm' | 'googleSheet' | 'walkin' | 'referral' | 'googleAds';

// ─── Source metadata (static) ────────────────────────────────────────────────

const SOURCE_META: Record<SourceKey, {
  label: string;
  icon: string;
  color: string;
  description: string;
  alwaysActive?: boolean;
}> = {
  metaAds: {
    label: 'Meta Lead Ads',
    icon: 'fa-brands fa-meta',
    color: '#1877f2',
    description: 'Capture leads directly from Facebook & Instagram ad forms',
  },
  whatsApp: {
    label: 'WhatsApp',
    icon: 'fa-brands fa-whatsapp',
    color: '#25d366',
    description: 'Auto-qualify leads who message your WhatsApp business number',
  },
  websiteForm: {
    label: 'Website Form',
    icon: 'fa-solid fa-globe',
    color: '#6366f1',
    description: 'Embed a lead capture form on your website or landing page',
  },
  googleSheet: {
    label: 'Google Sheets',
    icon: 'fa-solid fa-table',
    color: '#34a853',
    description: 'Import leads from Google Sheets via the Google Sheets integration',
  },
  walkin: {
    label: 'Walk-in',
    icon: 'fa-solid fa-person-walking',
    color: '#f59e0b',
    description: 'Students who visit your campus / office directly',
    alwaysActive: true,
  },
  referral: {
    label: 'Referral',
    icon: 'fa-solid fa-share-nodes',
    color: '#ec4899',
    description: 'Word-of-mouth referrals from existing students or staff',
    alwaysActive: true,
  },
  googleAds: {
    label: 'Google Ads',
    icon: 'fa-brands fa-google',
    color: '#ea4335',
    description: 'Capture leads via UTM parameters from Google Ads campaigns',
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return 'No leads yet';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function copyToClipboard(text: string, setCopied: (v: string) => void, key: string) {
  navigator.clipboard.writeText(text).then(() => {
    setCopied(key);
    setTimeout(() => setCopied(''), 2000);
  });
}

// ─── Configure Modal ─────────────────────────────────────────────────────────

interface ConfigModalProps {
  sourceKey: SourceKey;
  sourceData: SourceCard;
  onClose: () => void;
  onSave: (sourceKey: SourceKey, isConnected: boolean, config: any, autoActions: AutoActions) => Promise<void>;
  onTest: (sourceKey: SourceKey, currentConfig: Record<string, any>) => Promise<void>;
  onSetupWebhook?: () => Promise<void>;
  saving: boolean;
  testing: boolean;
  settingUpWebhook?: boolean;
  testResult: { success: boolean; message: string } | null;
  copied: string;
  setCopied: (v: string) => void;
}

const ConfigModal: React.FC<ConfigModalProps> = ({
  sourceKey, sourceData, onClose, onSave, onTest, onSetupWebhook, saving, testing, settingUpWebhook, testResult, copied, setCopied
}) => {
  const meta = SOURCE_META[sourceKey];
  const [activeTab, setActiveTab] = useState<'credentials' | 'autoActions'>('credentials');
  const [isConnected, setIsConnected] = useState(sourceData.isConnected);
  const [config, setConfig] = useState<Record<string, any>>(sourceData.config || {});
  const [autoActions, setAutoActions] = useState<AutoActions>(sourceData.autoActions || {
    sendWhatsAppWelcome: false,
    whatsAppWelcomeTemplate: 'Hi {{name}}, thanks for your interest! Our team will contact you shortly.',
    defaultPriority: 'warm',
    autoAssign: true,
    notifyAdminOnNewLead: false,
  });

  const [showHelp, setShowHelp] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const isMeta = sourceKey === 'metaAds';
  const sync = sourceData.sync;
  const webhookOk = sync?.webhookStatus === 'verified';

  /** Meta's required fields, checked before saving (a blank App ID used to save silently). */
  const validate = (): boolean => {
    if (!isMeta) return true;
    const errs: Record<string, string> = {};
    const appId = String(config.appId || '').trim();
    const pageId = String(config.pageId || '').trim();
    if (!String(config.pageAccessToken || '').trim()) errs.pageAccessToken = 'Paste the Page access token.';
    if (!appId) errs.appId = 'Type the App ID.';
    else if (!/^\d{6,20}$/.test(appId)) errs.appId = 'The App ID is a number, like 1130584002527752.';
    if (!String(config.appSecret || '').trim()) errs.appSecret = 'Paste the App Secret.';
    if (!pageId) errs.pageId = 'Type the Facebook Page ID.';
    else if (!/^\d{6,20}$/.test(pageId)) errs.pageId = 'The Page ID is a number.';
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };
  const handleSave = () => {
    if (!validate()) return;
    onSave(sourceKey, isConnected, { ...config, appId: String(config.appId || '').trim(), pageId: String(config.pageId || '').trim() }, autoActions);
  };
  const setField = (key: string, v: string) => {
    setConfig(c => ({ ...c, [key]: v }));
    if (fieldErrors[key]) setFieldErrors(e => { const n = { ...e }; delete n[key]; return n; });
  };

  const headerGradient = `linear-gradient(135deg, ${meta.color} 0%, ${meta.color}d9 100%)`;

  return (
    <div className="modal fade show d-block" style={{ background: 'rgba(0,0,0,0.55)', zIndex: 1055 }}>
      <div className="modal-dialog modal-lg modal-dialog-scrollable" style={{ maxWidth: 680 }}>
        <div className="modal-content border-0 shadow-lg" style={{ borderRadius: 14, overflow: 'hidden' }}>

          {/* ── Header ── */}
          <div className="modal-header border-0 px-4 py-3" style={{ background: headerGradient }}>
            <div className="d-flex align-items-center gap-3" style={{ minWidth: 0 }}>
              <div className="d-flex align-items-center justify-content-center flex-shrink-0"
                style={{ width: 46, height: 46, borderRadius: 12, background: 'rgba(255,255,255,0.2)', border: '1px solid rgba(255,255,255,0.3)' }}>
                <i className={`${meta.icon} text-white`} style={{ fontSize: 22 }} aria-hidden="true"></i>
              </div>
              <div style={{ minWidth: 0 }}>
                <h5 className="mb-0 fw-bold text-white" style={{ fontSize: '1.08rem' }}>Configure {meta.label}</h5>
                <div className="text-white" style={{ fontSize: '0.8rem', opacity: 0.85 }}>{meta.description}</div>
              </div>
            </div>
            <div className="d-flex align-items-center gap-2 flex-shrink-0">
              {isMeta && (
                <button type="button" className="btn btn-sm text-white d-flex align-items-center gap-1"
                  aria-expanded={showHelp} onClick={() => setShowHelp(h => !h)}
                  style={{ border: '1px solid rgba(255,255,255,0.55)', borderRadius: 8, background: showHelp ? 'rgba(255,255,255,0.18)' : 'transparent', fontSize: '0.8rem' }}>
                  <i className="fa-regular fa-circle-question" aria-hidden="true"></i> Help
                </button>
              )}
              <button className="btn-close btn-close-white ms-1" aria-label="Close" onClick={onClose}></button>
            </div>
          </div>

          {/* ── Tab Navigation ── */}
          <div className="px-4 pt-3 pb-0" style={{ background: '#fff', borderBottom: '1px solid #e9ecef' }}>
            <ul className="nav nav-tabs border-0" style={{ gap: 4 }}>
              {[
                { key: 'credentials', label: 'Configuration', icon: 'fa-solid fa-gear' },
                { key: 'autoActions', label: 'Auto-Actions', icon: 'fa-solid fa-bolt' },
              ].map(tab => (
                <li key={tab.key} className="nav-item">
                  <button
                    className={`nav-link fw-semibold px-3 py-2 border-0 ${activeTab === tab.key ? 'active' : 'text-secondary'}`}
                    style={{
                      fontSize: '0.85rem',
                      borderBottom: activeTab === tab.key ? `3px solid ${meta.color}` : '3px solid transparent',
                      color: activeTab === tab.key ? meta.color : undefined,
                      background: 'transparent',
                      borderRadius: 0,
                    }}
                    onClick={() => setActiveTab(tab.key as any)}
                  >
                    <i className={`${tab.icon} me-2`}></i>{tab.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* ── Modal Body ── */}
          <div className="modal-body p-4" style={{ background: '#f8fafc', minHeight: 320 }}>

            {/* ── CREDENTIALS TAB ── */}
            {activeTab === 'credentials' && (
              <>
                {/* Connection toggle */}
                {!meta.alwaysActive && (
                  <div className="d-flex align-items-center justify-content-between px-3 py-3 mb-3"
                    style={{
                      borderRadius: 12,
                      background: isConnected ? '#f0fdf4' : '#f8fafc',
                      border: `1px solid ${isConnected ? '#bbf7d0' : '#e2e8f0'}`,
                    }}>
                    <div className="d-flex align-items-center gap-2 flex-wrap" style={{ minWidth: 0 }}>
                      <i className={`fa-solid ${isConnected ? 'fa-circle-check' : 'fa-circle-pause'}`} aria-hidden="true"
                        style={{ color: isConnected ? '#16a34a' : '#94a3b8', fontSize: 18 }}></i>
                      <span className="fw-bold" style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                        {isConnected ? 'Source is Active' : 'Source is Off'}
                      </span>
                      <span className="d-none d-sm-inline" style={{ color: '#cbd5e1' }}>|</span>
                      <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {isConnected
                          ? (isMeta ? 'Leads are being captured from Meta (Facebook & Instagram)' : 'Leads are being captured')
                          : 'Switch on to start capturing leads'}
                      </span>
                    </div>
                    <div className="form-check form-switch mb-0 ms-2">
                      <input className="form-check-input" type="checkbox" role="switch" aria-label="Source active"
                        checked={isConnected} onChange={e => setIsConnected(e.target.checked)}
                        style={{ width: '2.6rem', height: '1.35rem', cursor: 'pointer' }} />
                    </div>
                  </div>
                )}

                {/* ── Source-specific fields ── */}
                {isMeta && showHelp && (
                  <div className="mb-3 p-3" style={{ borderRadius: 12, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '0.82rem', color: '#1e3a8a' }}>
                    <div className="fw-bold mb-2"><i className="fa-solid fa-list-check me-2" aria-hidden="true"></i>How to connect</div>
                    <ol className="mb-0 ps-3" style={{ lineHeight: 1.7 }}>
                      <li>Open <strong>developers.facebook.com → My Apps</strong> and pick the app your Page token came from.</li>
                      <li>In <strong>App settings → Basic</strong>, copy the <strong>App ID</strong> and the <strong>App secret</strong> (click Show).</li>
                      <li>Check the app is in <strong>Live</strong> mode. In Development mode Meta sends only test leads.</li>
                      <li>Fill in the fields below and click <strong>Save Changes</strong>. The webhook is set up for you.</li>
                    </ol>
                  </div>
                )}

                {isMeta && (
                  <>
                    <FieldGroup title="Meta API Credentials" subtitle="Connect your Meta app to capture leads in real time" icon="fa-solid fa-key" color={meta.color}>
                      <TextField label="Page Access Token" required secret icon="fa-solid fa-key"
                        value={config.pageAccessToken || ''} onChange={v => setField('pageAccessToken', v)}
                        placeholder="EAAxxxxxxxxxx..." error={fieldErrors.pageAccessToken}
                        hint="Get from Meta Business Suite → Apps → Your App → API Setup" />
                      <div className="row g-3">
                        <div className="col-md-6">
                          <TextField label="App ID" required icon="fa-solid fa-table-cells-large" inputMode="numeric"
                            value={config.appId || ''} onChange={v => setField('appId', v)}
                            placeholder="Type your App ID, e.g. 123456789012345" error={fieldErrors.appId}
                            hint="Meta Developer Console → Your App → Settings → Basic" />
                        </div>
                        <div className="col-md-6">
                          <TextField label="App Secret" required secret icon="fa-solid fa-lock"
                            value={config.appSecret || ''} onChange={v => setField('appSecret', v)}
                            placeholder="Your App Secret" error={fieldErrors.appSecret}
                            hint="Meta Developer Console → Your App → Settings → Basic" />
                        </div>
                      </div>
                      <div className="row g-3">
                        <div className="col-md-6">
                          <TextField label="Facebook Page ID" required icon="fa-brands fa-facebook" inputMode="numeric"
                            value={config.pageId || ''} onChange={v => setField('pageId', v)}
                            placeholder="123456789012345" error={fieldErrors.pageId}
                            hint="Found in Facebook Page Settings → About" />
                        </div>
                        <div className="col-md-6">
                          <TextField label="Ad Account ID (Optional)" icon="fa-solid fa-bullhorn"
                            value={config.adAccountId || ''} onChange={v => setField('adAccountId', v)}
                            placeholder="act_123456789" hint="Used to pull campaign cost data" />
                        </div>
                      </div>
                    </FieldGroup>

                    <FieldGroup title="Webhooks" icon="fa-solid fa-link" color={meta.color}
                      subtitle={webhookOk ? 'Meta sends each new lead here within seconds' : 'Without the webhook, leads arrive through the 5-minute backup sync'}
                      aside={
                        <span className="badge rounded-pill d-inline-flex align-items-center gap-1" role="status"
                          style={{ fontSize: '0.72rem', fontWeight: 700, padding: '5px 10px', background: webhookOk ? '#dcfce7' : '#fef3c7', color: webhookOk ? '#15803d' : '#b45309' }}>
                          <i className={`fa-solid ${webhookOk ? 'fa-bolt' : 'fa-triangle-exclamation'}`} aria-hidden="true"></i>
                          {webhookOk ? 'Instant delivery on' : 'Instant delivery off'}
                        </span>
                      }>
                      {!webhookOk && (
                        <div className="d-flex align-items-start justify-content-between gap-3 mb-3 p-3 flex-wrap"
                          style={{ borderRadius: 10, background: '#fffbeb', border: '1px solid #fde68a' }}>
                          <div style={{ fontSize: '0.8rem', color: '#92400e', minWidth: 0, flex: '1 1 260px' }}>
                            {sync?.webhookError || 'The webhook is not set up yet.'}
                            <div className="mt-1" style={{ color: '#a16207' }}>Fill in the App ID and App Secret, click <strong>Save Changes</strong>, then use this button if it still shows off.</div>
                          </div>
                          {onSetupWebhook && (
                            <button type="button" className="btn btn-sm fw-semibold flex-shrink-0" onClick={onSetupWebhook} disabled={settingUpWebhook}
                              style={{ background: meta.color, color: '#fff', borderRadius: 8, fontSize: '0.8rem' }}>
                              {settingUpWebhook
                                ? <><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Setting up…</>
                                : <><i className="fa-solid fa-satellite-dish me-2" aria-hidden="true"></i>Set up webhook</>}
                            </button>
                          )}
                        </div>
                      )}
                      <ReadonlyField label="Webhook URL" icon="fa-solid fa-link" badge="For manual setup"
                        hint="Only if you set the webhook up by hand: Meta Developer Console → Your App → Webhooks → Callback URL"
                        value={config.webhookUrl || 'Save settings to generate URL'}
                        field="metaWebhook" copied={copied} setCopied={setCopied} />
                      <ReadonlyField label="Verify Token" icon="fa-solid fa-shield-halved" badge="For manual setup"
                        hint="Only if you set the webhook up by hand: Meta Developer Console → Webhooks → Verify Token"
                        value={config.verifyToken || ''}
                        field="metaVerify" copied={copied} setCopied={setCopied} />
                    </FieldGroup>
                  </>
                )}

                {sourceKey === 'whatsApp' && (
                  <FieldGroup title="WhatsApp Cloud API Credentials" icon="fa-solid fa-key" color={meta.color}>
                    <TextField label="Access Token" value={config.accessToken || ''}
                      onChange={v => setConfig(c => ({ ...c, accessToken: v }))}
                      type="password" placeholder="EAAxxxxxxxxxx..."
                      hint="Get from Meta Developer Console → WhatsApp → API Setup" />
                    <div className="row g-3">
                      <div className="col-md-6">
                        <TextField label="Phone Number ID" value={config.phoneNumberId || ''}
                          onChange={v => setConfig(c => ({ ...c, phoneNumberId: v }))}
                          placeholder="1234567890"
                          hint="WhatsApp → Phone Numbers in Developer Console" />
                      </div>
                      <div className="col-md-6">
                        <TextField label="Business Account ID" value={config.businessAccountId || ''}
                          onChange={v => setConfig(c => ({ ...c, businessAccountId: v }))}
                          placeholder="123456789"
                          hint="Your WABA ID (optional)" />
                      </div>
                    </div>
                    <ReadonlyField label="Webhook URL" hint="Paste this URL in Meta Developer Console → WhatsApp → Configuration → Webhook"
                      value={config.webhookUrl || 'Save settings to generate URL'}
                      field="waWebhook" copied={copied} setCopied={setCopied} />
                    <ReadonlyField label="Verify Token" hint="Enter this token in the Verify Token field when setting up the webhook"
                      value={config.verifyToken || 'codebegun_verify'}
                      field="waVerify" copied={copied} setCopied={setCopied} />
                    <div className="row g-3 mt-1">
                      <div className="col-md-6">
                        <label className="form-label fw-semibold" style={{ fontSize: '0.83rem', color: '#374151' }}>
                          Qualification Language
                        </label>
                        <select className="form-select" value={config.qualificationLanguage || 'english'}
                          onChange={e => setConfig(c => ({ ...c, qualificationLanguage: e.target.value }))}>
                          <option value="english">🇬🇧 English</option>
                          <option value="telugu">🇮🇳 Telugu</option>
                          <option value="hindi">🇮🇳 Hindi</option>
                        </select>
                      </div>
                      <div className="col-md-6 d-flex align-items-end pb-1">
                        <div className="form-check form-switch mb-0">
                          <input className="form-check-input" type="checkbox" role="switch"
                            id="qaBot"
                            checked={config.enableQualificationBot !== false}
                            onChange={e => setConfig(c => ({ ...c, enableQualificationBot: e.target.checked }))} />
                          <label className="form-check-label fw-semibold" htmlFor="qaBot"
                            style={{ fontSize: '0.83rem', color: '#374151' }}>
                            Enable Qualification Bot
                          </label>
                        </div>
                      </div>
                    </div>
                  </FieldGroup>
                )}

                {sourceKey === 'websiteForm' && (
                  <FieldGroup title="Website Form Settings" icon="fa-solid fa-code" color={meta.color}>
                    <div className="mb-3">
                      <label className="form-label fw-semibold" style={{ fontSize: '0.83rem', color: '#374151' }}>
                        Allowed Domains <span className="fw-normal text-muted">(one per line)</span>
                      </label>
                      <LinesTextarea className="form-control font-monospace" rows={3}
                        style={{ fontSize: '0.82rem' }}
                        placeholder={'https://yourwebsite.com\nhttps://www.yourwebsite.com'}
                        value={config.allowedDomains || []}
                        onChange={allowedDomains => setConfig(c => ({ ...c, allowedDomains }))} />
                      <div className="form-text">Leave blank to allow all domains (not recommended for production)</div>
                    </div>
                    <TextField label="Redirect URL after form submission" value={config.redirectUrl || ''}
                      onChange={v => setConfig(c => ({ ...c, redirectUrl: v }))}
                      placeholder="https://yourwebsite.com/thank-you" />
                    {config.webhookUrl && (
                      <ReadonlyField label="Form Submission Endpoint"
                        hint="Use this URL for custom form integrations or API calls"
                        value={config.webhookUrl} field="formUrl" copied={copied} setCopied={setCopied} />
                    )}
                    {config.embedCode && (
                      <div className="mb-3">
                        <label className="form-label fw-semibold" style={{ fontSize: '0.83rem', color: '#374151' }}>
                          Embed Code
                        </label>
                        <div className="position-relative" style={{ borderRadius: 8, overflow: 'hidden' }}>
                          <pre className="p-3 mb-0" style={{
                            background: '#1e1e2e', color: '#cdd6f4',
                            fontSize: '0.76rem', overflowX: 'auto', borderRadius: 8
                          }}>
                            {config.embedCode}
                          </pre>
                          <button className="btn btn-sm position-absolute top-0 end-0 m-2"
                            style={{ background: 'rgba(255,255,255,0.15)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)' }}
                            onClick={() => copyToClipboard(config.embedCode, setCopied, 'embedCode')}>
                            <i className={`fa-solid ${copied === 'embedCode' ? 'fa-check' : 'fa-copy'} me-1`}></i>
                            {copied === 'embedCode' ? 'Copied!' : 'Copy'}
                          </button>
                        </div>
                        <div className="form-text">Paste before the &lt;/body&gt; tag on your website</div>
                      </div>
                    )}
                  </FieldGroup>
                )}

                {sourceKey === 'googleSheet' && (
                  <FieldGroup title="Google Sheets Integration" icon="fa-solid fa-table" color={meta.color}>
                    <div className="alert alert-info border-0 d-flex gap-3 align-items-start"
                      style={{ borderRadius: 10, background: '#eff6ff', color: '#1d4ed8' }}>
                      <i className="fa-solid fa-circle-info mt-1 flex-shrink-0"></i>
                      <div>
                        <div className="fw-semibold mb-1">Link your spreadsheets</div>
                        <div style={{ fontSize: '0.82rem' }}>
                          Choose which Google Sheets bring in leads and how their columns map. This toggle
                          controls whether Sheet-imported leads appear in your pipeline.
                        </div>
                        <Link to="/google-sheet-integration" className="btn btn-sm btn-primary mt-2" style={{ borderRadius: 8 }}>
                          <i className="fa-solid fa-table me-1"></i> Open Google Sheets setup
                        </Link>
                      </div>
                    </div>
                  </FieldGroup>
                )}

                {sourceKey === 'walkin' && (
                  <FieldGroup title="Walk-in Lead Settings" icon="fa-solid fa-person-walking" color={meta.color}>
                    <div className="alert border-0 d-flex gap-3 align-items-start mb-4"
                      style={{ borderRadius: 10, background: '#f0fdf4', color: '#15803d' }}>
                      <i className="fa-solid fa-circle-check mt-1 flex-shrink-0"></i>
                      <div>
                        <div className="fw-semibold">Always Active</div>
                        <div style={{ fontSize: '0.82rem' }}>Walk-in leads are always captured — no API setup needed.</div>
                      </div>
                    </div>
                    <div className="card border-0 p-3" style={{ borderRadius: 10, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
                      <div className="form-check form-switch mb-0">
                        <input className="form-check-input" type="checkbox" role="switch" id="quickCapture"
                          checked={config.quickCaptureEnabled !== false}
                          onChange={e => setConfig(c => ({ ...c, quickCaptureEnabled: e.target.checked }))} />
                        <label className="form-check-label fw-semibold" htmlFor="quickCapture"
                          style={{ fontSize: '0.88rem', color: '#374151' }}>
                          Show Quick Capture button on Lead List page
                        </label>
                        <div className="form-text mt-1">Adds a visible shortcut for staff to add walk-in leads in 3 taps</div>
                      </div>
                    </div>
                  </FieldGroup>
                )}

                {sourceKey === 'referral' && (
                  <FieldGroup title="Referral Settings" icon="fa-solid fa-share-nodes" color={meta.color}>
                    <div className="alert border-0 d-flex gap-3 align-items-start mb-4"
                      style={{ borderRadius: 10, background: '#f0fdf4', color: '#15803d' }}>
                      <i className="fa-solid fa-circle-check mt-1 flex-shrink-0"></i>
                      <div>
                        <div className="fw-semibold">Always Active</div>
                        <div style={{ fontSize: '0.82rem' }}>Referral leads can be added manually at any time.</div>
                      </div>
                    </div>
                    <div className="card border-0 p-3" style={{ borderRadius: 10, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
                      <div className="form-check form-switch mb-0">
                        <input className="form-check-input" type="checkbox" role="switch" id="trackReferrer"
                          checked={config.trackReferrerName !== false}
                          onChange={e => setConfig(c => ({ ...c, trackReferrerName: e.target.checked }))} />
                        <label className="form-check-label fw-semibold" htmlFor="trackReferrer"
                          style={{ fontSize: '0.88rem', color: '#374151' }}>
                          Prompt staff to enter referrer's name
                        </label>
                        <div className="form-text mt-1">When adding a referral lead, staff will be asked for the referrer's name</div>
                      </div>
                    </div>
                  </FieldGroup>
                )}

                {sourceKey === 'googleAds' && (
                  <FieldGroup title="Google Ads via UTM Tracking" icon="fa-brands fa-google" color={meta.color}>
                    <div className="alert border-0 d-flex gap-3 align-items-start mb-4"
                      style={{ borderRadius: 10, background: '#eff6ff', color: '#1d4ed8' }}>
                      <i className="fa-solid fa-circle-info mt-1 flex-shrink-0"></i>
                      <div>
                        <div className="fw-semibold">No API key needed</div>
                        <div style={{ fontSize: '0.82rem' }}>
                          Google Ads leads are captured when visitors fill your website form with Google Ads UTM parameters in the URL.
                        </div>
                      </div>
                    </div>
                    <div className="row g-3">
                      <div className="col-md-6">
                        <TextField label="UTM Source to track" value={config.utmSource || 'google'}
                          onChange={v => setConfig(c => ({ ...c, utmSource: v }))} placeholder="google" />
                      </div>
                      <div className="col-md-6">
                        <TextField label="UTM Medium to track" value={config.utmMedium || 'cpc'}
                          onChange={v => setConfig(c => ({ ...c, utmMedium: v }))} placeholder="cpc" />
                      </div>
                    </div>
                    <div className="form-text mt-1">
                      Example: <code>https://yoursite.com?utm_source=google&amp;utm_medium=cpc</code>
                    </div>
                  </FieldGroup>
                )}
              </>
            )}

            {/* ── AUTO-ACTIONS TAB ── */}
            {activeTab === 'autoActions' && (
              <FieldGroup title="Auto-Actions for New Leads from This Source" icon="fa-solid fa-bolt" color={meta.color}>
                {/* Priority */}
                <div className="mb-4">
                  <label className="form-label fw-semibold" style={{ fontSize: '0.83rem', color: '#374151' }}>
                    Default Priority
                  </label>
                  <div className="d-flex gap-2">
                    {(['hot', 'warm', 'cold'] as const).map(p => {
                      const styles: Record<string, { bg: string; border: string; text: string }> = {
                        hot:  { bg: 'linear-gradient(135deg,#ef4444,#dc2626)', border: '#ef4444', text: '#fff' },
                        warm: { bg: 'linear-gradient(135deg,#f59e0b,#d97706)', border: '#f59e0b', text: '#fff' },
                        cold: { bg: 'linear-gradient(135deg,#38bdf8,#0891b2)', border: '#38bdf8', text: '#fff' },
                      };
                      const isActive = autoActions.defaultPriority === p;
                      return (
                        <button key={p} type="button"
                          className="btn fw-semibold flex-fill"
                          style={{
                            padding: '9px 0',
                            fontSize: '0.85rem',
                            background: isActive ? styles[p].bg : '#fff',
                            color: isActive ? styles[p].text : '#64748b',
                            border: `1px solid ${isActive ? styles[p].border : '#dee2e6'}`,
                            borderRadius: 8,
                            boxShadow: isActive ? '0 3px 10px rgba(0,0,0,0.15)' : 'none',
                            transition: 'all 0.15s',
                          }}
                          onClick={() => setAutoActions(a => ({ ...a, defaultPriority: p }))}>
                          {p === 'hot' && <i className="fa-solid fa-fire me-1"></i>}
                          {p === 'warm' && <i className="fa-solid fa-sun me-1"></i>}
                          {p === 'cold' && <i className="fa-solid fa-snowflake me-1"></i>}
                          {p.charAt(0).toUpperCase() + p.slice(1)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Toggles */}
                <div className="card border-0 mb-4" style={{ borderRadius: 10, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
                  <div className="card-body p-0">
                    {[
                      { id: 'notifyAdmin', label: 'Notify Admin on New Lead', desc: 'Send an email/WhatsApp notification to admin when a new lead arrives', field: 'notifyAdminOnNewLead', value: autoActions.notifyAdminOnNewLead },
                    ].map((item, idx) => (
                      <div key={item.id} className={`d-flex align-items-center justify-content-between p-3 ${idx > 0 ? 'border-top' : ''}`}>
                        <div>
                          <div className="fw-semibold" style={{ fontSize: '0.88rem', color: '#1e293b' }}>{item.label}</div>
                          <div className="text-muted" style={{ fontSize: '0.77rem' }}>{item.desc}</div>
                        </div>
                        <div className="form-check form-switch mb-0 ms-3">
                          <input className="form-check-input" type="checkbox" role="switch" id={item.id}
                            style={{ width: '2.5rem', height: '1.3rem', cursor: 'pointer' }}
                            checked={item.value}
                            onChange={e => setAutoActions(a => ({ ...a, [item.field]: e.target.checked }))} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* WhatsApp welcome toggle + template */}
                <div className="card border-0" style={{ borderRadius: 10, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
                  <div className="card-body p-3">
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <div>
                        <div className="fw-semibold" style={{ fontSize: '0.88rem', color: '#1e293b' }}>
                          <i className="fa-brands fa-whatsapp me-2" style={{ color: '#25d366' }}></i>
                          Send WhatsApp Welcome Message
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.77rem' }}>Auto-send a welcome message when a new lead arrives</div>
                      </div>
                      <div className="form-check form-switch mb-0 ms-3">
                        <input className="form-check-input" type="checkbox" role="switch" id="waWelcome"
                          style={{ width: '2.5rem', height: '1.3rem', cursor: 'pointer' }}
                          checked={autoActions.sendWhatsAppWelcome}
                          onChange={e => setAutoActions(a => ({ ...a, sendWhatsAppWelcome: e.target.checked }))} />
                      </div>
                    </div>
                    {autoActions.sendWhatsAppWelcome && (
                      <div className="mt-3">
                        <label className="form-label fw-semibold" style={{ fontSize: '0.83rem', color: '#374151' }}>
                          Message Template
                        </label>
                        <textarea className="form-control" rows={3}
                          placeholder="Hi {{name}}, thanks for your interest! Our team will contact you shortly."
                          value={autoActions.whatsAppWelcomeTemplate}
                          onChange={e => setAutoActions(a => ({ ...a, whatsAppWelcomeTemplate: e.target.value }))} />
                        <div className="form-text">Use <code>{'{{name}}'}</code> to personalise the message</div>
                      </div>
                    )}
                  </div>
                </div>
              </FieldGroup>
            )}

            {/* Test Result */}
            {testResult && (
              <div className={`alert border-0 d-flex gap-2 align-items-center mt-3`}
                style={{
                  borderRadius: 10,
                  background: testResult.success ? '#f0fdf4' : '#fff7ed',
                  color: testResult.success ? '#15803d' : '#c2410c',
                }}>
                <i className={`fa-solid ${testResult.success ? 'fa-circle-check' : 'fa-triangle-exclamation'} flex-shrink-0`}></i>
                <span style={{ fontSize: '0.88rem' }}>{testResult.message}</span>
              </div>
            )}
          </div>

          {/* ── Footer ── */}
          <div className="modal-footer border-0 px-4 py-3" style={{ background: '#fff', borderTop: '1px solid #e9ecef' }}>
            <button className="btn btn-sm px-3 fw-semibold" onClick={() => onTest(sourceKey, config)} disabled={testing}
              style={{ border: '1px solid #cbd5e1', borderRadius: 8, color: '#1e293b', background: '#fff', fontSize: '0.84rem' }}>
              {testing
                ? <><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Testing...</>
                : <><i className="fa-solid fa-flask me-2" aria-hidden="true"></i>Test Connection</>}
            </button>
            <div className="ms-auto d-flex gap-2">
              <button className="btn btn-sm px-3 fw-semibold" onClick={onClose}
                style={{ border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff', color: '#334155', fontSize: '0.84rem' }}>Cancel</button>
              <button className="btn btn-primary btn-sm px-4 fw-semibold" onClick={handleSave} disabled={saving}
                style={{ background: meta.color, borderColor: meta.color, borderRadius: 8, fontSize: '0.84rem' }}>
                {saving
                  ? <><span className="spinner-border spinner-border-sm me-2"></span>Saving...</>
                  : <><i className="fa-solid fa-floppy-disk me-2"></i>Save Changes</>}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── Small reusable sub-components ───────────────────────────────────────────

const FieldGroup: React.FC<{
  title: string; icon: string; color: string; children: React.ReactNode;
  subtitle?: string; aside?: React.ReactNode;
}> = ({ title, icon, color, children, subtitle, aside }) => (
  <section className="mb-3" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden' }}>
    <div className="d-flex align-items-start justify-content-between gap-2 px-3 py-3" style={{ borderBottom: '1px solid #f1f5f9', background: '#fbfdff' }}>
      <div className="d-flex align-items-start gap-2" style={{ minWidth: 0 }}>
        <i className={icon} aria-hidden="true" style={{ color, fontSize: 17, marginTop: 3 }}></i>
        <div style={{ minWidth: 0 }}>
          <h6 className="fw-bold mb-0" style={{ fontSize: '0.95rem', color: '#0f172a' }}>{title}</h6>
          {subtitle && <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{subtitle}</div>}
        </div>
      </div>
      {aside && <div className="flex-shrink-0">{aside}</div>}
    </div>
    <div className="px-3 pt-3 pb-1">{children}</div>
  </section>
);

const TextField: React.FC<{
  label: string; field?: string; value: string; onChange: (v: string) => void;
  type?: string; placeholder?: string; hint?: string;
  /** Shows a red asterisk. */
  required?: boolean;
  /** Masked input with a show/hide button. */
  secret?: boolean;
  icon?: string; error?: string; inputMode?: 'text' | 'numeric';
}> = ({ label, value, onChange, type = 'text', placeholder, hint, required, secret, icon, error, inputMode }) => {
  const [shown, setShown] = useState(false);
  const id = React.useId();
  const inputType = secret ? (shown ? 'text' : 'password') : type;
  return (
    <div className="mb-3">
      <label htmlFor={id} className="form-label fw-semibold mb-1 d-flex align-items-center gap-2" style={{ fontSize: '0.86rem', color: '#1e293b' }}>
        {icon && <i className={icon} aria-hidden="true" style={{ color: '#2563eb', fontSize: 13 }}></i>}
        <span>{label}{required && <span style={{ color: '#dc2626' }} aria-hidden="true"> *</span>}</span>
      </label>
      <div className="position-relative">
        <input id={id} className={`form-control${error ? ' is-invalid' : ''}`} type={inputType} value={value} placeholder={placeholder}
          inputMode={inputMode} required={required} aria-invalid={!!error} autoComplete="off" spellCheck={false}
          style={{ fontSize: '0.9rem', borderColor: error ? undefined : '#cbd5e1', color: '#0f172a', borderRadius: 8, paddingRight: secret ? 42 : undefined }}
          onChange={e => onChange(e.target.value)} />
        {secret && (
          <button type="button" className="btn btn-sm position-absolute top-50 translate-middle-y border-0"
            style={{ right: 4, color: '#64748b', background: 'transparent' }}
            aria-label={shown ? `Hide ${label}` : `Show ${label}`} onClick={() => setShown(s => !s)}>
            <i className={`fa-regular ${shown ? 'fa-eye' : 'fa-eye-slash'}`} aria-hidden="true"></i>
          </button>
        )}
      </div>
      {error
        ? <div className="mt-1" role="alert" style={{ fontSize: '0.78rem', color: '#dc2626' }}>{error}</div>
        : hint && <div className="form-text mt-1" style={{ fontSize: '0.76rem', color: '#64748b' }}>{hint}</div>}
    </div>
  );
};

const ReadonlyField: React.FC<{
  label: string; value: string; field: string; hint?: string;
  copied: string; setCopied: (v: string) => void;
  icon?: string;
  /** Small pill next to the label. Defaults to "Copy Required". */
  badge?: string;
}> = ({ label, value, field, hint, copied, setCopied, icon, badge = 'Copy Required' }) => (
  <div className="mb-3">
    <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
      {icon && <i className={icon} aria-hidden="true" style={{ color: '#2563eb', fontSize: 13 }}></i>}
      <span className="fw-semibold" style={{ fontSize: '0.86rem', color: '#1e293b' }}>{label}</span>
      <span className="badge rounded-pill" style={{ fontSize: '0.68rem', background: '#dbeafe', color: '#1d4ed8', fontWeight: 600 }}>
        <i className="fa-regular fa-copy me-1" aria-hidden="true"></i>{badge}
      </span>
    </div>
    {hint && <div className="mb-2" style={{ fontSize: '0.76rem', color: '#64748b' }}>{hint}</div>}
    <div className="d-flex align-items-center justify-content-between gap-3 px-3 py-2" style={{ background: '#0f172a', borderRadius: 10 }}>
      <code className="me-2" style={{ fontSize: '0.8rem', color: '#e2e8f0', wordBreak: 'break-all', lineHeight: 1.6 }}>{value}</code>
      <button type="button" className="btn btn-sm flex-shrink-0 fw-semibold d-flex align-items-center gap-1"
        style={{
          background: copied === field ? '#16a34a' : 'transparent',
          color: '#fff', border: `1px solid ${copied === field ? '#16a34a' : '#475569'}`, borderRadius: 8,
          fontSize: '0.78rem', whiteSpace: 'nowrap', minWidth: 80, justifyContent: 'center',
        }}
        aria-label={`Copy ${label}`}
        onClick={() => copyToClipboard(value, setCopied, field)}>
        <i className={`fa-${copied === field ? 'solid fa-check' : 'regular fa-copy'}`} aria-hidden="true"></i>
        {copied === field ? 'Copied!' : 'Copy'}
      </button>
    </div>
  </div>
);

// ─── Source Card Component ────────────────────────────────────────────────────

const SourceCardComponent: React.FC<{
  sourceKey: SourceKey;
  data: SourceCard;
  onConfigure: () => void;
  onSync?: () => void;
  syncing?: boolean;
  syncResult?: { success: boolean; message: string } | null;
}> = ({ sourceKey, data, onConfigure, onSync, syncing, syncResult }) => {
  const meta = SOURCE_META[sourceKey];
  const isActive = meta.alwaysActive || data.isConnected;

  return (
    <div className="col-12 col-sm-6 col-lg-4">
      <div className="card h-100 border-0 shadow-sm" style={{
        borderRadius: 10,
        borderLeft: `4px solid ${isActive ? meta.color : '#e2e8f0'}`,
      }}>
        <div className="card-body p-3 d-flex flex-column">

          {/* ── Header: icon + name + badge ── */}
          <div className="d-flex align-items-center gap-3 mb-3">
            <div className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 44, height: 44, background: meta.color + '15' }}>
              <i className={meta.icon} style={{ color: meta.color, fontSize: 20 }}></i>
            </div>
            <div className="flex-grow-1" style={{ minWidth: 0 }}>
              <div className="fw-bold text-truncate mb-1" style={{ fontSize: '0.95rem', color: '#1e293b' }}>
                {meta.label}
              </div>
              <span className="d-inline-flex align-items-center gap-1 rounded-pill px-2 py-0"
                style={{
                  fontSize: '0.7rem', fontWeight: 600,
                  background: isActive ? '#dcfce7' : '#f1f5f9',
                  color: isActive ? '#15803d' : '#64748b',
                  lineHeight: '1.6',
                }}>
                <span style={{
                  width: 6, height: 6, borderRadius: '50%', display: 'inline-block', flexShrink: 0,
                  background: isActive ? '#16a34a' : '#94a3b8',
                }}></span>
                {meta.alwaysActive ? 'Always Active' : (isActive ? 'Connected' : 'Not connected')}
              </span>
            </div>
          </div>

          {/* ── Description ── */}
          <p className="text-muted mb-3" style={{ fontSize: '0.8rem', lineHeight: 1.55, flexGrow: 1 }}>
            {meta.description}
          </p>

          {/* ── Sync Result (Meta only) ── */}
          {sourceKey === 'metaAds' && data.isConnected && (
            <div className="small rounded-2 p-2 mb-3" style={{ background: '#f8fafc', fontSize: '0.76rem' }}>
              {data.sync?.stale && (
                <div className="rounded-2 px-2 py-2 mb-2 d-flex gap-2 align-items-start" role="alert"
                  style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c' }}>
                  <i className="fa-solid fa-triangle-exclamation flex-shrink-0 mt-1"></i>
                  <span>
                    <strong>Meta leads are not coming in automatically.</strong> The last successful sync was{' '}
                    {data.sync?.lastSuccessAt ? new Date(data.sync.lastSuccessAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'never'}.
                    {' '}New leads may be waiting at Meta. Click <strong>Sync Now</strong> below to bring them in.
                  </span>
                </div>
              )}
              <div className="fw-semibold">Automatic recovery every 5 minutes</div>
              <div>Status: {data.sync?.status === 'syncing' ? 'Syncing...' : data.sync?.status === 'healthy' ? 'Up to date' : data.sync?.status === 'needs_attention' ? 'Needs attention' : 'Waiting for first check'}</div>
              <div>Last successful sync: {data.sync?.lastSuccessAt ? new Date(data.sync.lastSuccessAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Not yet'}</div>
              <div>Webhook: {data.sync?.webhookStatus === 'verified' ? 'Verified' : data.sync?.webhookStatus?.replace(/_/g, ' ') || 'Awaiting verification'}</div>
              {data.sync?.tokenExpiresAt && <div>Token expires: {new Date(data.sync.tokenExpiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div>}
              {data.sync?.lastError && <div className="text-danger" role="status">{data.sync.lastError}</div>}
              {data.sync?.webhookError && <div className="text-warning">{data.sync.webhookError}</div>}
            </div>
          )}
          {sourceKey === 'metaAds' && syncResult && (
            <div className="rounded-2 px-3 py-2 mb-3 d-flex gap-2 align-items-start"
              style={{
                background: syncResult.success ? '#f0fdf4' : '#fff7ed',
                border: `1px solid ${syncResult.success ? '#bbf7d0' : '#fed7aa'}`,
                fontSize: '0.78rem',
                color: syncResult.success ? '#15803d' : '#c2410c',
              }}>
              <i className={`fa-solid ${syncResult.success ? 'fa-circle-check' : 'fa-triangle-exclamation'} flex-shrink-0 mt-1`}></i>
              <span>{syncResult.message}</span>
            </div>
          )}

          {/* ── Stats: 3-col Bootstrap grid ── */}
          <div className="row g-2 mb-3">
            <div className="col-4">
              <div className="text-center rounded-2 py-2" style={{ background: '#f8fafc' }}>
                <div className="fw-bold lh-1 mb-1" style={{ color: meta.color, fontSize: '1.15rem' }}>
                  {data.stats?.leadsThisMonth ?? 0}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>This month</div>
              </div>
            </div>
            <div className="col-4">
              <div className="text-center rounded-2 py-2" style={{ background: '#f8fafc' }}>
                <div className="fw-bold lh-1 mb-1" style={{ color: '#1e293b', fontSize: '1.15rem' }}>
                  {data.stats?.leadsTotal ?? 0}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>All time</div>
              </div>
            </div>
            <div className="col-4">
              <div className="text-center rounded-2 py-2" style={{ background: '#f8fafc' }}>
                <div className="fw-bold lh-1 mb-1 text-truncate px-1" style={{ color: '#1e293b', fontSize: '0.75rem' }}>
                  {timeAgo(data.stats?.lastLeadAt ?? null)}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Last lead</div>
              </div>
            </div>
          </div>

          {/* ── Buttons ── */}
          <div className="d-flex gap-2">
            <button className="btn btn-sm fw-semibold flex-grow-1" onClick={onConfigure}
              style={{
                background: isActive ? meta.color : '#f8fafc',
                color: isActive ? '#fff' : '#64748b',
                border: `1px solid ${isActive ? meta.color : '#e2e8f0'}`,
                borderRadius: 6,
                fontSize: '0.83rem',
              }}>
              <i className="fa-solid fa-gear me-2"></i>Configure
            </button>
            {sourceKey === 'metaAds' && isActive && onSync && (
              <button className="btn btn-sm fw-semibold" onClick={onSync} disabled={syncing}
                title="Pull leads from Meta page forms manually"
                style={{
                  background: '#fff',
                  color: meta.color,
                  border: `1px solid ${meta.color}`,
                  borderRadius: 6,
                  fontSize: '0.83rem',
                  whiteSpace: 'nowrap',
                  minWidth: 90,
                }}>
                {syncing
                  ? <><span className="spinner-border spinner-border-sm me-1"></span>Syncing</>
                  : <><i className="fa-solid fa-arrows-rotate me-1"></i>Sync Now</>}
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );
};

// ─── Main Page ────────────────────────────────────────────────────────────────

const LeadSourcesPage: React.FC = () => {
  const [config, setConfig] = useState<SourceConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeModal, setActiveModal] = useState<SourceKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [copied, setCopied] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ success: boolean; message: string } | null>(null);
  const [settingUpWebhook, setSettingUpWebhook] = useState(false);

  // Third-party section
  const [showAddTP, setShowAddTP] = useState(false);
  const [newTPName, setNewTPName] = useState('');
  const [addingTP, setAddingTP] = useState(false);

  const loadingRef = useRef(false);
  const mountedRef = useRef(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const load = useCallback(async (silent = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      if (!silent) setLoading(true);
      setError('');
      const data = await leadSourceConfigApi.getSources();
      if (!mountedRef.current) return;
      setConfig(data.data);
      setLastRefreshed(new Date());
    } catch (e: any) {
      if (mountedRef.current) setError(e.message || 'Failed to load source configuration');
    } finally {
      loadingRef.current = false;
      if (mountedRef.current && !silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true; load();
    return () => { mountedRef.current = false; };
  }, [load]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden && !activeModal) load(true); };
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [load, activeModal]);

  const handleSave = async (
    sourceKey: SourceKey,
    isConnected: boolean,
    cfg: any,
    autoActions: AutoActions
  ) => {
    setSaving(true);
    setTestResult(null);
    try {
      await leadSourceConfigApi.updateSource(sourceKey, { isConnected, config: cfg, autoActions });
      // Auto-subscribe webhook when Meta Ads is saved as connected
      if (sourceKey === 'metaAds' && isConnected) {
        try {
          const result = await metaLeadsApi.setupWebhook();
          if (!result.success) setError(result.message || 'Meta settings saved, but webhook setup needs attention.');
        } catch (e: any) { setError(e.message || 'Meta settings saved, but webhook setup needs attention.'); }
      }
      setSaveSuccess(`${SOURCE_META[sourceKey].label} settings saved!`);
      setTimeout(() => setSaveSuccess(''), 3000);
      setActiveModal(null);
      await load();
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (sourceKey: SourceKey, currentConfig: Record<string, any> = {}) => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await leadSourceConfigApi.testConnection(sourceKey, currentConfig);
      setTestResult({ success: result.success, message: result.message });
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Test failed' });
    } finally {
      setTesting(false);
    }
  };

  const handleAddTP = async () => {
    if (!newTPName.trim()) return;
    setAddingTP(true);
    try {
      await leadSourceConfigApi.addThirdPartySource({ name: newTPName.trim() });
      setNewTPName('');
      setShowAddTP(false);
      await load();
    } catch (e: any) {
      alert(e.message || 'Failed to add source');
    } finally {
      setAddingTP(false);
    }
  };

  const handleRemoveTP = async (name: string) => {
    if (!window.confirm(`Remove ${name} integration?`)) return;
    try {
      await leadSourceConfigApi.removeThirdPartySource(name);
      await load();
    } catch (e: any) {
      alert(e.message || 'Failed to remove source');
    }
  };

  const handleSetupWebhook = async () => {
    setSettingUpWebhook(true);
    setTestResult(null);
    try {
      const result = await metaLeadsApi.setupWebhook();
      setTestResult({ success: result.success, message: result.message });
      if (result.success) await load(); // so the Webhooks card shows "Instant delivery on" straight away
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Webhook setup failed' });
    } finally {
      setSettingUpWebhook(false);
    }
  };

  const handleMetaSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const result = await metaLeadsApi.syncLeads();
      setSyncResult({ success: result.success, message: result.message });
      if (result.success && result.created > 0) await load();
      setTimeout(() => setSyncResult(null), 8000);
    } catch (e: any) {
      setSyncResult({ success: false, message: e.message || 'Sync failed' });
    } finally {
      setSyncing(false);
    }
  };

  const sourceKeys: SourceKey[] = ['metaAds', 'whatsApp', 'websiteForm', 'googleSheet', 'walkin', 'referral', 'googleAds'];

  const connectedCount = config
    ? sourceKeys.filter(k => SOURCE_META[k].alwaysActive || config[k]?.isConnected).length
    : 0;
  const totalLeadsThisMonth = config
    ? sourceKeys.reduce((sum, k) => sum + (config[k]?.stats?.leadsThisMonth ?? 0), 0)
    : 0;

  return (
    <div className="container-fluid py-4 px-4">

      {/* ── Page header ── */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4">
        <div>
          <h4 className="fw-bold mb-1" style={{ color: '#1e293b' }}>
            <i className="fa-solid fa-plug-circle-bolt me-2" style={{ color: '#6366f1' }}></i>
            Lead Sources & Integrations
          </h4>
          <p className="text-muted mb-0" style={{ fontSize: '0.88rem' }}>
            Manage every channel that brings leads into your CRM pipeline.
            <span className="d-block small text-muted">Auto-refresh every 30 seconds{lastRefreshed ? ' - updated ' + lastRefreshed.toLocaleTimeString('en-IN') : ''}</span>
          </p>
        </div>
        <button className="btn btn-outline-secondary btn-sm px-3" onClick={() => load()} disabled={loading}>
          <i className={`fa-solid fa-arrows-rotate me-2 ${loading ? 'fa-spin' : ''}`}></i>Refresh
        </button>
      </div>

      {/* ── Summary stats ── */}
      <div className="row g-3 mb-4">
        {[
          { label: 'Active Sources',          value: connectedCount,                                          icon: 'fa-solid fa-circle-dot',    color: '#6366f1' },
          { label: 'Leads This Month',         value: totalLeadsThisMonth,                                     icon: 'fa-solid fa-user-plus',     color: '#10b981' },
          { label: 'Total Sources Available',  value: sourceKeys.length + (config?.thirdParty?.length ?? 0),  icon: 'fa-solid fa-layer-group',   color: '#f59e0b' },
        ].map(s => (
          <div key={s.label} className="col-12 col-sm-4">
            <div className="card border-0 shadow-sm" style={{ borderRadius: 10, borderLeft: `3px solid ${s.color}` }}>
              <div className="card-body py-3 px-3 d-flex align-items-center gap-3">
                <div className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: 40, height: 40, background: s.color + '15' }}>
                  <i className={s.icon} style={{ color: s.color, fontSize: 16 }}></i>
                </div>
                <div>
                  <div className="fw-bold mb-0" style={{ fontSize: '1.5rem', color: '#1e293b', lineHeight: 1.1 }}>{s.value}</div>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>{s.label}</div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Success toast */}
      {saveSuccess && (
        <div className="alert alert-success alert-dismissible d-flex gap-2 align-items-center mb-4">
          <i className="fa-solid fa-circle-check"></i>
          {saveSuccess}
          <button type="button" className="btn-close ms-auto" onClick={() => setSaveSuccess('')}></button>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="alert alert-danger d-flex gap-2 align-items-center mb-4">
          <i className="fa-solid fa-triangle-exclamation"></i>
          {error}
          <button className="btn btn-sm btn-outline-danger ms-auto" onClick={() => load()}>Retry</button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="row g-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="col-sm-6 col-xl-4">
              <div className="card border-0 shadow-sm" style={{ borderRadius: 12, height: 200 }}>
                <div className="card-body p-4">
                  <div className="placeholder-glow">
                    <span className="placeholder col-8 mb-3 rounded d-block" style={{ height: 20 }}></span>
                    <span className="placeholder col-5 rounded d-block" style={{ height: 14 }}></span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Source cards */}
      {!loading && config && (
        <>
          {/* Section label */}
          <div className="d-flex align-items-center gap-2 mb-3">
            <span className="fw-bold" style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8' }}>
              Lead Channels
            </span>
            <span className="badge rounded-pill" style={{ background: '#f1f5f9', color: '#64748b', fontSize: '0.7rem', fontWeight: 600 }}>
              {sourceKeys.length}
            </span>
          </div>
          <div className="row g-3 mb-4">
            {sourceKeys.map(key => (
              <SourceCardComponent
                key={key}
                sourceKey={key}
                data={config[key]}
                onConfigure={() => { setActiveModal(key); setTestResult(null); }}
                onSync={key === 'metaAds' ? handleMetaSync : undefined}
                syncing={key === 'metaAds' ? syncing : undefined}
                syncResult={key === 'metaAds' ? syncResult : undefined}
              />
            ))}
          </div>

          {/* Third-party section */}
          <div className="card border-0 shadow-sm" style={{ borderRadius: 12 }}>
            <div className="card-body p-4">
              <div className="d-flex align-items-center justify-content-between mb-3">
                <div>
                  <h6 className="fw-bold mb-1">
                    <i className="fa-solid fa-handshake me-2 text-secondary"></i>
                    Third-party Portals
                  </h6>
                  <small className="text-muted">IndiaMART, Sulekha, JustDial, and any other lead portals</small>
                </div>
                <button className="btn btn-sm btn-outline-primary" onClick={() => setShowAddTP(true)}>
                  <i className="fa-solid fa-plus me-2"></i>Add Portal
                </button>
              </div>

              {config.thirdParty.length === 0 && !showAddTP && (
                <div className="text-center py-5 text-muted">
                  <i className="fa-solid fa-handshake fs-1 mb-3 d-block opacity-25"></i>
                  No third-party portals configured yet.<br />
                  <small>Add IndiaMART, Sulekha, or JustDial to auto-capture those leads.</small>
                </div>
              )}

              {config.thirdParty.map(tp => (
                <div key={tp._id || tp.name} className="d-flex align-items-center justify-content-between p-3 rounded mb-2"
                  style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div className="d-flex align-items-center gap-3">
                    <div className="rounded-circle d-flex align-items-center justify-content-center"
                      style={{ width: 36, height: 36, background: '#dbeafe' }}>
                      <i className="fa-solid fa-building text-primary" style={{ fontSize: 14 }}></i>
                    </div>
                    <div>
                      <div className="fw-medium small">{tp.name}</div>
                      <div className="text-muted" style={{ fontSize: 11 }}>
                        {tp.stats.leadsThisMonth} leads this month · Last: {timeAgo(tp.stats.lastLeadAt)}
                      </div>
                    </div>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    {tp.webhookUrl && (
                      <button className="btn btn-sm btn-outline-secondary"
                        onClick={() => copyToClipboard(tp.webhookUrl!, setCopied, tp.name)}>
                        <i className={`fa-solid ${copied === tp.name ? 'fa-check text-success' : 'fa-copy'} me-1`}></i>
                        {copied === tp.name ? 'Copied!' : 'Copy URL'}
                      </button>
                    )}
                    <button className="btn btn-sm btn-outline-danger" onClick={() => handleRemoveTP(tp.name)}>
                      <i className="fa-solid fa-trash"></i>
                    </button>
                  </div>
                </div>
              ))}

              {showAddTP && (
                <div className="d-flex gap-2 mt-3">
                  <input className="form-control form-control-sm" placeholder="Portal name (e.g., IndiaMART)"
                    value={newTPName} onChange={e => setNewTPName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleAddTP()} />
                  <button className="btn btn-sm btn-primary" onClick={handleAddTP} disabled={addingTP || !newTPName.trim()}>
                    {addingTP ? <span className="spinner-border spinner-border-sm"></span> : 'Add'}
                  </button>
                  <button className="btn btn-sm btn-outline-secondary" onClick={() => { setShowAddTP(false); setNewTPName(''); }}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Configure Modal */}
      {activeModal && config && (
        <ConfigModal
          sourceKey={activeModal}
          sourceData={config[activeModal]}
          onClose={() => { setActiveModal(null); setTestResult(null); }}
          onSave={handleSave}
          onTest={handleTest}
          onSetupWebhook={activeModal === 'metaAds' ? handleSetupWebhook : undefined}
          saving={saving}
          testing={testing}
          settingUpWebhook={settingUpWebhook}
          testResult={testResult}
          copied={copied}
          setCopied={setCopied}
        />
      )}
    </div>
  );
};

export default LeadSourcesPage;
