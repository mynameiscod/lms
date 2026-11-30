import React, { useState, useEffect } from 'react';
import { telHref, waNumber } from '../../utils/phone';
import { useParams, useNavigate } from 'react-router-dom';
import { leadApi, leadStageApi, qualificationApi, followUpApi, userApi, meetingApi, leadPipelineApi } from '../../api';
import SalesCallRecordingCard from '../../components/leads/SalesCallRecordingCard';
import LeadAiCalls from './LeadAiCalls';
import { leadArchiveApi, archiveError } from '../../api/leadArchiveApi';
import ChatPanel from '../../components/WhatsAppChat/ChatPanel';
import { canChat } from '../../api/whatsAppChatApi';
import { useAuth } from '../../contexts/AuthContext';
import StageChangeDialog from '../../components/leads/StageChangeDialog';
import LeadMeetingsCard from '../../components/leads/LeadMeetingsCard';
import LeadFeeCard from '../../components/leads/LeadFeeCard';
import LeadMetaEventsCard from '../../components/leads/LeadMetaEventsCard';
import './LeadDetailV2.css';

interface Lead {
  _id: string;
  name: string;
  phone: string;
  email: string;
  priority: string;
  stage: string;
  stageId?: { _id: string; name: string } | string;
  subStageId?: { _id: string; name: string } | null;
  reasonId?: { _id: string; name: string } | null;
  pendingApproval?: { stageName?: string } | null;
  source: string;
  sourceDetails?: { adName?: string; adId?: string; adSetName?: string; campaignName?: string; adHeadline?: string };
  assignedTo?: { _id?: string; name?: string; firstName?: string; lastName?: string } | null;
  courseInterested?: string;
  nextFollowUp?: string;
  demoBookedAt?: string;
  demoNotes?: string;
  createdAt: string;
  activities?: Activity[];
  qualificationAnswers?: Record<string, string>;
  customFields?: Record<string, any>;
  reEnquiryCount?: number;
  lastReEnquiryAt?: string;
  reEnquiryUnseen?: boolean;
  reEnquiries?: { at: string; channel: string; adName?: string; campaignName?: string; note?: string }[];
}

/**
 * Who an entry on the timeline belongs to. Entries the system writes by itself (a WhatsApp chat
 * starting a lead, Outpero's AI, a Meta sync, round-robin assignment) are filed under an admin
 * account in the data, so naming that account would say a person did it; they are labelled by
 * what really did it. Everything else shows the person's name.
 */
export const activityAuthor = (a: { type: string; description: string; createdBy?: { name?: string; firstName?: string; lastName?: string } | null }): string => {
  const d = a.description || '';
  if (d.startsWith('🤖')) return 'Outpero AI';
  if (d.startsWith('📞 AI call')) return 'Outpero AI';
  if (d.startsWith('📣 Came from a WhatsApp ad')) return 'WhatsApp ad';
  if (d.startsWith('⚠️ No call or note')) return 'System alert';
  if (a.type === 'whatsapp' && /^(Lead created from WhatsApp|WhatsApp:|WhatsApp qualification)/.test(d)) return 'WhatsApp (automatic)';
  if (a.type === 'created' && /synced from Meta/i.test(d)) return 'Meta lead form (automatic)';
  if (a.type === 'assignment' && /automatic|round robin/i.test(d)) return 'Auto-assignment';
  const c = a.createdBy;
  const person = c ? (c.name || [c.firstName, c.lastName].filter(Boolean).join(' ')).trim() : '';
  return person || 'System';
};

interface Activity {
  _id: string;
  type: string;
  description: string;
  createdAt: string;
  createdBy?: { name?: string; firstName?: string; lastName?: string } | null;
  recordingUrl?: string;
  callOutcome?: string;
}

interface Stage {
  _id: string;
  name: string;
  color: string;
  order: number;
  requiresReason?: boolean;
}

interface Question {
  _id: string;
  id?: string;
  question: string;
  type: string;
  options?: string[];
}

const LeadDetailV2: React.FC = () => {
  const { leadId } = useParams<{ leadId: string }>();
  const navigate = useNavigate();
  
  const [lead, setLead] = useState<Lead | null>(null);
  const [archiveMsg, setArchiveMsg] = useState('');
  const [stages, setStages] = useState<Stage[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'timeline' | 'details' | 'checklist'>('timeline');
  const { user: currentUser } = useAuth();
  const chatAllowed = canChat(currentUser as any);
  const visitedRef = React.useRef<Set<string>>(new Set());
  const [showChat, setShowChat] = useState(false);
  const [showAssign, setShowAssign] = useState(false);
  const [staff, setStaff] = useState<any[]>([]);
  const [assignTo, setAssignTo] = useState('');
  const [assigning, setAssigning] = useState(false);
  const canReassign = !!currentUser && (currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'TENANT_ADMIN' || ((currentUser as any).permissions || []).some((p: string) => ['manage_leads', 'edit_leads'].includes(p)));
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteType, setNoteType] = useState('note');
  const [followUpDate, setFollowUpDate] = useState('');
  const [checklistAnswers, setChecklistAnswers] = useState<Record<string, string>>({});
  const [recordingFile, setRecordingFile] = useState<File | null>(null);
  const [callOutcome, setCallOutcome] = useState('');
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [demoDate, setDemoDate] = useState('');
  const [demoNotes, setDemoNotes] = useState('');
  const [demoSaving, setDemoSaving] = useState(false);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [convertPassword, setConvertPassword] = useState('Welcome@123');
  const [converting, setConverting] = useState(false);
  const [toast, setToast] = useState<{ show: boolean; message: string; type: string }>({ show: false, message: '', type: 'success' });
  const [stageDialog, setStageDialog] = useState<{ open: boolean; stageId: string | null }>({ open: false, stageId: null });
  const [meetingsVersion, setMeetingsVersion] = useState(0);
  const [callOutcomes, setCallOutcomes] = useState<{ code: string; label: string }[]>([]);
  useEffect(() => {
    leadPipelineApi.getPicklist('call_outcome', true)
      .then((res: any) => setCallOutcomes((res.data || []).map((o: any) => ({ code: o.code, label: o.label }))))
      .catch(() => setCallOutcomes([]));
  }, []);

  useEffect(() => {
    if (leadId) {
      fetchData();
    }
  }, [leadId]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [leadRes, stagesRes, configRes] = await Promise.all([
        leadApi.getLeadById(leadId!),
        leadStageApi.getStages(),
        qualificationApi.getConfig()
      ]);
      
      const leadData = leadRes.data;
      setLead({
        ...leadData,
        stage: leadData.stageId?.name || leadData.stage || 'New',
        courseInterested: Array.isArray(leadData.courseInterest) 
          ? leadData.courseInterest.join(', ') 
          : leadData.courseInterest || ''
      });
      setStages(stagesRes.data || []);
      setQuestions(configRes.data?.questions || []);
      // qualificationAnswers comes back as { qid: { questionId, answer, answeredBy, ... } }
      // Extract just the answer string for each question
      const rawAnswers = leadData.qualificationAnswers || {};
      const flatAnswers: Record<string, string> = {};
      Object.entries(rawAnswers).forEach(([qid, val]: [string, any]) => {
        if (val && typeof val === 'object' && 'answer' in val) {
          flatAnswers[qid] = String(val.answer ?? '');
        } else if (typeof val === 'string') {
          flatAnswers[qid] = val;
        }
      });
      setChecklistAnswers(flatAnswers);
    } catch (error) {
      console.error('Error fetching data:', error);
      showToast('Failed to load lead details', 'error');
    } finally {
      setLoading(false);
    }
  };

  const showToast = (message: string, type: string = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
  };

  // Pressing Call counts once in Team Activity, labelled as a started call (not a connected one). Then the dialler
  // opens and the person records how it went, which completes that same entry rather than adding another.
  const handleCall = () => {
    if (lead?.phone) {
      leadApi.logCallClick(leadId!).then((r: any) => { if (r?.data?.logged) fetchData(); }).catch(() => undefined);
      window.location.href = telHref(lead.phone);
      setNoteType('call');
      setNoteText('');
      setCallOutcome('');
      setShowNoteModal(true);
    }
  };

  // The real chat opens in a side drawer. Only a message that is actually sent from it is logged (by the server).
  const handleWhatsApp = () => {
    if (!lead?.phone) return;
    // Pressing WhatsApp counts once in Team Activity; sending a message from the chat completes that same entry.
    leadApi.logWhatsAppClick(leadId!).then((r: any) => { if (r?.data?.logged) fetchData(); }).catch(() => undefined);
    if (chatAllowed) { setShowChat(true); return; }
    // Without chat permission the only option is the phone's own WhatsApp; nothing is logged for that.
    window.open(`https://wa.me/${waNumber(lead.phone)}`, '_blank');
  };

  const openReassign = async () => {
    setAssignTo((lead?.assignedTo as any)?._id || '');
    setShowAssign(true);
    if (!staff.length) {
      try {
        const res = await userApi.getUsers();
        setStaff((res.data || []).filter((u: any) => ['TENANT_ADMIN', 'INSTRUCTOR', 'STAFF'].includes(u.role) || u.customRoleId));
      } catch { showToast('Could not load the team list', 'error'); }
    }
  };

  const saveReassign = async () => {
    if (!lead) return;
    setAssigning(true);
    try {
      await leadApi.updateLead(leadId!, { assignedTo: assignTo || null });
      setShowAssign(false);
      showToast(assignTo ? 'Lead reassigned' : 'Lead unassigned');
      fetchData();
    } catch (e: any) {
      showToast(e?.message || 'Could not reassign this lead', 'error');
    } finally { setAssigning(false); }
  };

  const openInWhatsAppApp = () => {
    if (lead?.phone) window.open(`https://wa.me/${waNumber(lead.phone)}`, '_blank');
  };

  const handleAddActivity = async (type: string, description: string) => {
    try {
      await leadApi.addActivity(leadId!, { type, description });
      fetchData();
      showToast('Activity logged');
    } catch (error) {
      showToast('Failed to log activity', 'error');
    }
  };

  // Every stage change goes through the stage → sub-stage → reason dialog.
  const handleStageChange = (stageName?: string) => {
    const stage = stageName ? stages.find(s => s.name === stageName) : null;
    setStageDialog({ open: true, stageId: stage?._id || null });
  };

  const handlePriorityChange = async (priority: string) => {
    try {
      await leadApi.updateLead(leadId!, { priority });
      setLead(prev => prev ? { ...prev, priority } : null);
      showToast(`Priority set to ${priority}`);
    } catch (error) {
      showToast('Failed to update priority', 'error');
    }
  };

  const handleSaveNote = async () => {
    if (!noteText.trim()) return;
    try {
      const data: { type: string; description: string; callOutcome?: string } = {
        type: noteType,
        description: noteText
      };
      if (noteType === 'call' && callOutcome) {
        data.callOutcome = callOutcome;
      }
      await leadApi.addActivity(leadId!, data, recordingFile || undefined);
      setNoteText('');
      setCallOutcome('');
      setRecordingFile(null);
      setShowNoteModal(false);
      fetchData();
      showToast('Activity added');
    } catch (error) {
      showToast('Failed to add activity', 'error');
    }
  };

  const handleSaveFollowUp = async () => {
    if (!followUpDate) return;
    try {
      // Update lead's nextFollowUp field
      await leadApi.updateLead(leadId!, { nextFollowUp: followUpDate });
      // Create a FollowUpReminder so it appears on the calendar
      await followUpApi.create({
        leadId: leadId!,
        type: 'call',
        title: `Follow-up with ${lead?.name || 'lead'}`,
        scheduledAt: new Date(followUpDate).toISOString(),
        description: 'Follow-up scheduled from lead detail',
        priority: 'medium',
      }).catch(() => {}); // non-blocking
      setLead(prev => prev ? { ...prev, nextFollowUp: followUpDate } : null);
      setShowFollowUpModal(false);
      showToast('Follow-up scheduled');
    } catch (error) {
      showToast('Failed to schedule follow-up', 'error');
    }
  };

  const handleSaveDemo = async () => {
    if (!demoDate) return;
    setDemoSaving(true);
    try {
      // A demo is a Meeting: attendance (attended / no-show / rescheduled) is tracked on it,
      // and the server sets the lead's demoBookedAt.
      await meetingApi.create({
        leadId: leadId!, type: 'online_demo', title: `Demo with ${lead?.name || 'lead'}`,
        scheduledAt: new Date(demoDate).toISOString(), notes: demoNotes || undefined,
      });
      if (demoNotes) await leadApi.updateLead(leadId!, { demoNotes }).catch(() => {});
      setMeetingsVersion(v => v + 1);
      // Create a FollowUpReminder of type 'demo' so it appears on the calendar
      await followUpApi.create({
        leadId: leadId!,
        type: 'demo',
        title: `Demo with ${lead?.name || 'lead'}`,
        scheduledAt: new Date(demoDate).toISOString(),
        description: demoNotes || 'Demo booking from lead detail',
        priority: 'high',
      }).catch(() => {}); // non-blocking
      setLead(prev => prev ? { ...prev, demoBookedAt: demoDate, demoNotes } : null);
      setShowDemoModal(false);
      showToast('Demo booked successfully');
    } catch (error: any) {
      showToast(error?.message || 'Failed to book demo', 'error');
    } finally {
      setDemoSaving(false);
    }
  };

  const handleSaveChecklist = async () => {
    try {
      // Build answers array in the format the qualificationApi expects
      const answers = Object.entries(checklistAnswers)
        .filter(([_, ans]) => ans !== undefined && ans !== null && String(ans).trim() !== '')
        .map(([questionId, answer]) => ({
          questionId,
          answer,
          skipped: false,
        }));

      if (answers.length === 0) {
        showToast('Please answer at least one question before saving', 'error');
        return;
      }

      const total = questions.length || answers.length;
      const progress = total > 0 ? Math.round((answers.length / total) * 100) : 0;

      await qualificationApi.saveLeadAnswers(leadId!, { answers, progress });
      showToast('Checklist saved');
      // Reload to confirm persistence
      fetchData();
    } catch (error: any) {
      console.error('Save checklist error:', error);
      showToast(error?.message || 'Failed to save checklist', 'error');
    }
  };

  const handleConvertToStudent = async () => {
    try {
      setConverting(true);
      await leadApi.convertToStudent(leadId!, convertPassword);
      setShowConvertModal(false);
      showToast('Lead converted to student successfully!');
      fetchData();
    } catch (error: any) {
      showToast(error?.message || 'Failed to convert lead', 'error');
    } finally {
      setConverting(false);
    }
  };

  const formatDate = (date: string) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatRelativeTime = (date: string) => {
    if (!date) return '';
    const now = new Date();
    const d = new Date(date);
    const diff = now.getTime() - d.getTime();
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    const weeks = Math.floor(days / 7);
    const months = Math.floor(days / 30);
    
    if (seconds < 60) return `${seconds}s ago`;
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    if (weeks < 4) return `${weeks}w ago`;
    if (months < 12) return `${months}mo ago`;
    return formatDate(date);
  };

  const formatTimeDifference = (date1: string, date2: string) => {
    if (!date1 || !date2) return '';
    const d1 = new Date(date1);
    const d2 = new Date(date2);
    const diff = Math.abs(d1.getTime() - d2.getTime());
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    const weeks = Math.floor(days / 7);
    const months = Math.floor(days / 30);
    
    if (seconds < 60) return `${seconds} seconds`;
    if (minutes < 60) return `${minutes} minute${minutes !== 1 ? 's' : ''}`;
    if (hours < 24) return `${hours} hour${hours !== 1 ? 's' : ''}`;
    if (days < 7) return `${days} day${days !== 1 ? 's' : ''}`;
    if (weeks < 4) return `${weeks} week${weeks !== 1 ? 's' : ''}`;
    return `${months} month${months !== 1 ? 's' : ''}`;
  };

  const getActivityIcon = (type: string) => {
    const icons: Record<string, string> = {
      call: '📞',
      whatsapp: '💬',
      email: '📧',
      note: '📝',
      meeting: '📅',
      created: '✨',
      stage_change: '🔄',
      default: '📌'
    };
    return icons[type] || icons.default;
  };

  const getPriorityColor = (priority: string) => {
    const colors: Record<string, string> = {
      hot: '#dc2626',
      warm: '#f59e0b',
      cold: '#3b82f6'
    };
    return colors[priority?.toLowerCase()] || colors.cold;
  };

  if (loading) {
    return (
      <div className="ld2-loading">
        <div className="ld2-spinner"></div>
        <p>Loading lead details...</p>
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="ld2-error">
        <h2>Lead not found</h2>
        <button onClick={() => navigate('/leads')}>Back to Leads</button>
      </div>
    );
  }

  const answeredCount = Object.keys(checklistAnswers).filter(k => checklistAnswers[k]).length;

  return (
    <div className="ld2-container">
      {/* Toast */}
      {toast.show && (
        <div className={`ld2-toast ld2-toast-${toast.type}`}>
          {toast.message}
        </div>
      )}

      {(lead as any).archivedAt && (
        <div style={{ background: '#fdf3dc', color: '#8a5a00', padding: '10px 16px', borderRadius: 8, margin: '0 0 12px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
          <span style={{ flex: 1 }}>
            This lead is archived ({new Date((lead as any).archivedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            {(lead as any).archiveReason ? ` — ${(lead as any).archiveReason}` : ''}). It is hidden from All Leads, counts and messages.
            {archiveMsg && <b> {archiveMsg}</b>}
          </span>
          <button
            onClick={async () => {
              try { await leadArchiveApi.restore({ leadIds: [lead._id] }); setLead({ ...(lead as any), archivedAt: null }); setArchiveMsg(''); }
              catch (e) { setArchiveMsg(archiveError(e, 'Only an admin can restore it.')); }
            }}
            style={{ border: '1px solid #8a5a00', background: '#fff', color: '#8a5a00', borderRadius: 8, padding: '6px 12px', fontWeight: 600, cursor: 'pointer' }}
          >Restore</button>
        </div>
      )}
      {/* Header */}
      <header className="ld2-header">
        <div className="ld2-header-left">
          <button className="ld2-back-btn" onClick={() => navigate('/leads')}>
            <i className="bi bi-arrow-left"></i>
          </button>
          <div className="ld2-lead-title">
            <h1>{lead.name}</h1>
            <span 
              className="ld2-priority-badge"
              style={{ backgroundColor: getPriorityColor(lead.priority) }}
            >
              {lead.priority?.toUpperCase() || 'COLD'}
            </span>
          </div>
        </div>
        <div className="ld2-header-actions">
          <button className="ld2-action-btn ld2-action-call" onClick={handleCall}>
            <i className="bi bi-telephone-fill"></i>
            <span>Call</span>
          </button>
          <button className="ld2-action-btn ld2-action-whatsapp" onClick={handleWhatsApp}>
            <i className="bi bi-whatsapp"></i>
            <span>WhatsApp</span>
          </button>
          <button className="ld2-action-btn ld2-action-demo" onClick={() => { setDemoDate(lead.demoBookedAt ? lead.demoBookedAt.slice(0,16) : ''); setDemoNotes(lead.demoNotes || ''); setShowDemoModal(true); }}>
            <i className="bi bi-camera-video"></i>
            <span>{lead.demoBookedAt ? 'Reschedule Demo' : 'Book Demo'}</span>
          </button>
          <button className="ld2-action-btn ld2-action-convert" onClick={() => { setConvertPassword('Welcome@123'); setShowConvertModal(true); }}>
            <i className="bi bi-person-check"></i>
            <span>Convert</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="ld2-main">
        {/* Left Column - Summary + Timeline */}
        <div className="ld2-left-col">
          {/* Quick Summary Card */}
          <div className="ld2-summary-card">
            <div className="ld2-summary-grid">
              <div className="ld2-summary-item">
                <i className="bi bi-telephone"></i>
                <div>
                  <label>Phone</label>
                  <a href={telHref(lead.phone)} onClick={() => { if (lead.phone) leadApi.logCallClick(leadId!).then((r: any) => { if (r?.data?.logged) fetchData(); }).catch(() => undefined); }}>{lead.phone || '-'}</a>
                </div>
              </div>
              <div className="ld2-summary-item">
                <i className="bi bi-envelope"></i>
                <div>
                  <label>Email</label>
                  <a href={`mailto:${lead.email}`}>{lead.email || '-'}</a>
                </div>
              </div>
              <div className="ld2-summary-item">
                <i className="bi bi-flag"></i>
                <div>
                  <label>Stage</label>
                  <span>
                    {lead.stage}
                    {lead.subStageId?.name && <span className="ld2-substage"> › {lead.subStageId.name}</span>}
                    {lead.reasonId?.name && <span className="ld2-substage"> · {lead.reasonId.name}</span>}
                    {lead.pendingApproval?.stageName && <span className="ld2-pending"> (waiting for approval: {lead.pendingApproval.stageName})</span>}
                  </span>
                </div>
              </div>
              <div className="ld2-summary-item">
                <i className="bi bi-geo-alt"></i>
                <div>
                  <label>Source</label>
                  <span>{lead.source || '-'}</span>
                </div>
              </div>
              {(lead.sourceDetails?.adName || lead.sourceDetails?.adId || lead.sourceDetails?.campaignName) && (
                <div className="ld2-summary-item">
                  <i className="bi bi-megaphone"></i>
                  <div>
                    <label>Ad</label>
                    <span title={lead.sourceDetails.adId ? `Ad id ${lead.sourceDetails.adId}` : undefined}>
                      {[lead.sourceDetails.campaignName, lead.sourceDetails.adSetName, lead.sourceDetails.adName || lead.sourceDetails.adHeadline].filter(Boolean).join(' › ') || `Ad ${lead.sourceDetails.adId}`}
                    </span>
                  </div>
                </div>
              )}
              <div className="ld2-summary-item">
                <i className="bi bi-person"></i>
                <div>
                  <label>Assigned To</label>
                  <span>
                    {lead.assignedTo
                      ? (lead.assignedTo.name || `${lead.assignedTo.firstName || ''} ${lead.assignedTo.lastName || ''}`.trim() || 'Unassigned')
                      : 'Unassigned'}
                    {canReassign && <button type="button" className="ld2-reassign-btn" onClick={openReassign}>Reassign</button>}
                  </span>
                </div>
              </div>
              <div className="ld2-summary-item">
                <i className="bi bi-clock"></i>
                <div>
                  <label>Last Activity</label>
                  <span>{formatRelativeTime(lead.activities?.[0]?.createdAt || lead.createdAt)}</span>
                </div>
              </div>
              {lead.demoBookedAt && (
                <div className="ld2-summary-item">
                  <i className="bi bi-camera-video-fill" style={{ color: '#7c3aed' }}></i>
                  <div>
                    <label>Demo Booked</label>
                    <span style={{ color: '#7c3aed', fontWeight: 600 }}>{formatDate(lead.demoBookedAt)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Repeat enquiry: the person came back. Stays until somebody works the lead. */}
          {lead.reEnquiryUnseen && (
            <div className="ld2-reenq-banner">
              <strong>🔁 Enquired again{lead.reEnquiryCount && lead.reEnquiryCount > 1 ? ` (${lead.reEnquiryCount} times)` : ''}</strong>
              <span>
                {lead.lastReEnquiryAt ? new Date(lead.lastReEnquiryAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''}
                {(() => { const r = lead.reEnquiries?.[lead.reEnquiries.length - 1]; const ad = r ? [r.campaignName, r.adName].filter(Boolean).join(' › ') : ''; return ad ? ` · ${ad}` : ''; })()}
                . Call or add a note to clear this.
              </span>
            </div>
          )}

          {/* Stage Pipeline */}
          <div className="ld2-stage-pipeline">
            <div className="ld2-stage-head">
              <h3>Lead Stage</h3>
              <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => handleStageChange()}>Change stage</button>
            </div>
            <div className="ld2-stages">
              {(() => {
                // Only six stages fit. A lead sitting in a stage outside them (e.g. "With Outpero")
                // must still show where it is, and must not turn the six shown into "done".
                const currentIdx = stages.findIndex(s => s.name === lead.stage);
                const hidden = currentIdx >= 6;
                // Green means "the lead really was in this stage", read from its stage-change history, not guessed from position.
                const visited = new Set<string>();
                (lead.activities || []).forEach(a => {
                  const m = /^Stage changed from "(.*)" to "(.*)"/.exec(a.description || '');
                  if (m) { visited.add(m[1]); visited.add(m[2]); }
                });
                visitedRef.current = visited;
                return hidden ? [...stages.slice(0, 5), stages[currentIdx]] : stages.slice(0, 6);
              })().map((stage, index, shown) => (
                <button
                  key={stage._id}
                  className={`ld2-stage-btn ${lead.stage === stage.name ? 'active' : ''} ${
                    lead.stage !== stage.name && visitedRef.current.has(stage.name) ? 'completed' : ''
                  }`}
                  onClick={() => handleStageChange(stage.name)}
                  style={{ 
                    '--stage-color': stage.color || '#6366f1'
                  } as React.CSSProperties}
                >
                  <span className="ld2-stage-num">{index + 1}</span>
                  <span className="ld2-stage-name">{stage.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Priority Row — mobile only (hidden on desktop via CSS) */}
          <div className="ld2-mobile-priority">
            <div className="ld2-mobile-priority-title">🎯 Priority</div>
            <div className="ld2-priority-btns">
              {['hot', 'warm', 'cold'].map(p => (
                <button
                  key={p}
                  className={`ld2-priority-btn ld2-priority-${p} ${lead.priority === p ? 'active' : ''}`}
                  onClick={() => handlePriorityChange(p)}
                >
                  {p === 'hot' && '🔥'}
                  {p === 'warm' && '☀️'}
                  {p === 'cold' && '❄️'}
                  <span>{p}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Tabs */}
          <div className="ld2-tabs">
            <button 
              className={activeTab === 'timeline' ? 'active' : ''} 
              onClick={() => setActiveTab('timeline')}
            >
              <i className="bi bi-clock-history"></i> Timeline
            </button>
            <button 
              className={activeTab === 'details' ? 'active' : ''} 
              onClick={() => setActiveTab('details')}
            >
              <i className="bi bi-info-circle"></i> Details
            </button>
            <button 
              className={activeTab === 'checklist' ? 'active' : ''} 
              onClick={() => setActiveTab('checklist')}
            >
              <i className="bi bi-list-check"></i> Checklist
              {answeredCount > 0 && <span className="ld2-tab-badge">{answeredCount}</span>}
            </button>
          </div>

          {/* Tab Content */}
          <div className="ld2-tab-content">
            {activeTab === 'timeline' && lead && <LeadAiCalls leadId={lead._id} />}
            {activeTab === 'timeline' && (
              <div className="ld2-timeline">
                <div className="ld2-timeline-header">
                  <h3>Activity Timeline</h3>
                  <button className="ld2-btn-add" onClick={() => setShowNoteModal(true)}>
                    <i className="bi bi-plus"></i> Add Note
                  </button>
                </div>
                {/* Mobile-only quick upload button */}
                <label className="ld2-quick-upload" htmlFor="quick-recording-upload">
                  <i className="bi bi-mic-fill"></i>
                  <span>{recordingFile ? recordingFile.name : 'Tap to upload call recording'}</span>
                  <input
                    type="file"
                    id="quick-recording-upload"
                    accept="audio/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setRecordingFile(f);
                      if (f) {
                        setNoteType('call');
                        setShowNoteModal(true);
                      }
                    }}
                  />
                </label>
                {lead.activities && lead.activities.length > 0 ? (
                  <div className="ld2-timeline-list">
                    {(() => {
                      const sortedActivities = [...lead.activities].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                      return sortedActivities.map((activity, index) => (
                        <React.Fragment key={activity._id || index}>
                          <div className="ld2-timeline-item">
                            <div className="ld2-timeline-icon">
                              {getActivityIcon(activity.type)}
                            </div>
                            <div className="ld2-timeline-content">
                              <div className="ld2-timeline-meta">
                                <span className="ld2-timeline-type">{activity.type}</span>
                                {activity.callOutcome && (
                                  <span className={`ld2-call-outcome ld2-outcome-${activity.callOutcome}`}>
                                    {activity.callOutcome.replace('_', ' ')}
                                  </span>
                                )}
                                <span className="ld2-timeline-time">{formatRelativeTime(activity.createdAt)}</span>
                              </div>
                              <p>{activity.description}</p>
                              {activity.recordingUrl && (
                                <div className="ld2-recording">
                                  <i className="bi bi-mic-fill"></i>
                                  <audio controls src={activity.recordingUrl} />
                                </div>
                              )}
                              <span className="ld2-timeline-user">by {activityAuthor(activity)}</span>
                            </div>
                          </div>
                          {index < sortedActivities.length - 1 && (
                            <div className="ld2-timeline-gap">
                              <span className="ld2-gap-line"></span>
                              <span className="ld2-gap-time">
                                {formatTimeDifference(activity.createdAt, sortedActivities[index + 1].createdAt)} later
                              </span>
                              <span className="ld2-gap-line"></span>
                            </div>
                          )}
                        </React.Fragment>
                      ));
                    })()}
                  </div>
                ) : (
                  <div className="ld2-empty">
                    <i className="bi bi-clock-history"></i>
                    <p>No activities yet</p>
                    <button onClick={() => setShowNoteModal(true)}>Add first note</button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'details' && (
              <div className="ld2-details">
                <h3>Lead Details</h3>
                <div className="ld2-details-list">
                  <div className="ld2-detail-row">
                    <label>Course Interest</label>
                    <span>{lead.courseInterested || '-'}</span>
                  </div>
                  <div className="ld2-detail-row">
                    <label>Next Follow-up</label>
                    <span>{lead.nextFollowUp ? formatDate(lead.nextFollowUp) : 'Not scheduled'}</span>
                  </div>
                  <div className="ld2-detail-row">
                    <label>Created</label>
                    <span>{formatDate(lead.createdAt)}</span>
                  </div>
                  {lead.customFields && Object.entries(lead.customFields).map(([key, value]) => (
                    <div key={key} className="ld2-detail-row">
                      <label>{key}</label>
                      <span>{String(value) || '-'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'checklist' && (
              <div className="ld2-checklist">
                <div className="ld2-checklist-header">
                  <h3>Qualification Checklist</h3>
                  <span className="ld2-checklist-progress">
                    {answeredCount}/{questions.length} answered
                  </span>
                </div>
                <div className="ld2-checklist-list">
                  {questions.map((q, index) => {
                    const qid = q._id || q.id || String(index);
                    return (
                    <div key={qid} className="ld2-checklist-item">
                      <div className="ld2-checklist-num">{index + 1}</div>
                      <div className="ld2-checklist-content">
                        <label>{q.question}</label>
                        {q.type === 'select' && q.options ? (
                          <select
                            value={checklistAnswers[qid] || ''}
                            onChange={(e) => setChecklistAnswers(prev => ({ ...prev, [qid]: e.target.value }))}
                          >
                            <option value="">Select...</option>
                            {q.options.map(opt => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder="Enter answer..."
                            value={checklistAnswers[qid] || ''}
                            onChange={(e) => setChecklistAnswers(prev => ({ ...prev, [qid]: e.target.value }))}
                          />
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
                {questions.length > 0 && (
                  <button className="ld2-btn-save" onClick={handleSaveChecklist}>
                    <i className="bi bi-check2"></i> Save Checklist
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column - Priority & Quick Actions (Desktop) */}
        <div className="ld2-right-col">
          {/* Priority Card */}
          <div className="ld2-card">
            <h4>Priority</h4>
            <div className="ld2-priority-btns">
              {['hot', 'warm', 'cold'].map(p => (
                <button
                  key={p}
                  className={`ld2-priority-btn ld2-priority-${p} ${lead.priority === p ? 'active' : ''}`}
                  onClick={() => handlePriorityChange(p)}
                >
                  {p === 'hot' && '🔥'}
                  {p === 'warm' && '☀️'}
                  {p === 'cold' && '❄️'}
                  <span>{p}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Next Follow-up Card */}
          <div className="ld2-card">
            <h4>Next Follow-up</h4>
            {lead.nextFollowUp ? (
              <div className="ld2-followup-info">
                <i className="bi bi-calendar-event"></i>
                <span>{formatDate(lead.nextFollowUp)}</span>
              </div>
            ) : (
              <p className="ld2-text-muted">No follow-up scheduled</p>
            )}
            <button className="ld2-btn-outline" onClick={() => setShowFollowUpModal(true)}>
              <i className="bi bi-calendar-plus"></i> Schedule
            </button>
          </div>

          {/* Quick Stats */}
          <div className="ld2-card">
            <h4>Quick Stats</h4>
            <div className="ld2-stats">
              <div className="ld2-stat">
                <span className="ld2-stat-value">{lead.activities?.filter(a => a.type === 'call').length || 0}</span>
                <span className="ld2-stat-label">Calls</span>
              </div>
              <div className="ld2-stat">
                <span className="ld2-stat-value">{lead.activities?.filter(a => a.type === 'note').length || 0}</span>
                <span className="ld2-stat-label">Notes</span>
              </div>
              <div className="ld2-stat">
                <span className="ld2-stat-value">{answeredCount}</span>
                <span className="ld2-stat-label">Answered</span>
              </div>
            </div>
          </div>

          {/* Sales Call Recordings */}
          <LeadMeetingsCard leadId={lead._id} version={meetingsVersion} onChanged={(m) => { showToast(m); fetchData(); }} onError={(m) => showToast(m, 'error')} />
          <LeadFeeCard lead={lead} onSaved={(m) => { showToast(m); fetchData(); }} onError={(m) => showToast(m, 'error')} />
          <LeadMetaEventsCard leadId={lead._id} version={typeof lead.stageId === 'object' ? lead.stageId?._id : lead.stageId} />
          <SalesCallRecordingCard leadId={lead._id} />
        </div>
      </div>

      {/* Sticky Bottom Action Bar (Mobile) */}
      <div className="ld2-bottom-bar">
        <button className="ld2-bottom-btn ld2-bottom-call" onClick={handleCall}>
          <i className="bi bi-telephone-fill"></i>
          <span>Call Now</span>
        </button>
        <button className="ld2-bottom-btn" onClick={() => setShowFollowUpModal(true)}>
          <i className="bi bi-calendar-plus"></i>
          <span>Follow-up</span>
        </button>
        <button className="ld2-bottom-btn" onClick={() => setShowNoteModal(true)}>
          <i className="bi bi-pencil"></i>
          <span>Add Note</span>
        </button>
      </div>

      {/* WhatsApp chat drawer */}
      {showChat && lead.phone && (
        <>
          <div className="ld2-drawer-backdrop" onClick={() => setShowChat(false)} />
          <aside className="ld2-drawer" role="dialog" aria-label={`WhatsApp chat with ${lead.name}`}>
            <div className="ld2-drawer-head">
              <div>
                <h3><i className="bi bi-whatsapp"></i> {lead.name}</h3>
                <small>{lead.phone}</small>
              </div>
              <div className="ld2-drawer-tools">
                <button type="button" className="ld2-drawer-link" onClick={openInWhatsAppApp} title="Opens WhatsApp on your own phone or WhatsApp Web. Not recorded in this chat.">
                  Open in WhatsApp app
                </button>
                <button type="button" className="ld2-drawer-close" onClick={() => { setShowChat(false); fetchData(); }} aria-label="Close"><i className="bi bi-x-lg"></i></button>
              </div>
            </div>
            <div className="ld2-drawer-body">
              <ChatPanel phone={lead.phone} name={lead.name} />
            </div>
          </aside>
        </>
      )}

      {/* Note Modal */}
      {showNoteModal && (
        <div className="ld2-modal-overlay" onClick={() => setShowNoteModal(false)}>
          <div className="ld2-modal" onClick={e => e.stopPropagation()}>
            <div className="ld2-modal-header">
              <h3>Add Activity</h3>
              <button onClick={() => setShowNoteModal(false)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <div className="ld2-modal-body">
              <div className="ld2-form-group">
                <label>Type</label>
                <div className="ld2-type-btns">
                  {['note', 'call', 'whatsapp', 'email', 'meeting'].map(t => (
                    <button
                      key={t}
                      className={noteType === t ? 'active' : ''}
                      onClick={() => setNoteType(t)}
                    >
                      {getActivityIcon(t)} {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ld2-form-group">
                <label>Note</label>
                <textarea
                  placeholder="Enter your note..."
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  rows={4}
                />
              </div>
              {noteType === 'call' && (
                <div className="ld2-form-group">
                  <label>Call Outcome</label>
                  <select
                    value={callOutcome}
                    onChange={(e) => setCallOutcome(e.target.value)}
                    className="ld2-select"
                  >
                    <option value="">Select outcome...</option>
                    {/* The institute's call-outcome list (Lead Pipeline → Call outcomes). */}
                    {callOutcomes.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}
                  </select>
                </div>
              )}
              {/* Upload recording — always available for all activity types */}
              <div className="ld2-form-group">
                <label>
                  <i className="bi bi-mic"></i> Upload Recording (optional)
                </label>
                <div className="ld2-file-upload">
                  <input
                    type="file"
                    accept="audio/*"
                    id="recording-upload"
                    onChange={(e) => setRecordingFile(e.target.files?.[0] || null)}
                  />
                  <label htmlFor="recording-upload" className="ld2-file-label">
                    <i className="bi bi-cloud-upload"></i>
                    {recordingFile ? recordingFile.name : 'Choose audio file...'}
                  </label>
                  {recordingFile && (
                    <button
                      className="ld2-file-remove"
                      onClick={() => setRecordingFile(null)}
                    >
                      <i className="bi bi-x"></i>
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="ld2-modal-footer">
              <button className="ld2-btn-cancel" onClick={() => { setShowNoteModal(false); setRecordingFile(null); setCallOutcome(''); setNoteType('note'); }}>Cancel</button>
              <button className="ld2-btn-primary" onClick={handleSaveNote}>Save Activity</button>
            </div>
          </div>
        </div>
      )}

      {/* Reassign modal */}
      {showAssign && (
        <div className="ld2-modal-overlay" onClick={() => setShowAssign(false)}>
          <div className="ld2-modal" onClick={e => e.stopPropagation()}>
            <div className="ld2-modal-header">
              <h3>Reassign lead</h3>
              <button onClick={() => setShowAssign(false)}><i className="bi bi-x-lg"></i></button>
            </div>
            <div className="ld2-modal-body">
              <div className="ld2-form-group">
                <label>Assign {lead.name} to</label>
                <select className="ld2-select" value={assignTo} onChange={e => setAssignTo(e.target.value)}>
                  <option value="">Unassigned</option>
                  {staff.map((u: any) => <option key={u._id} value={u._id}>{u.firstName} {u.lastName}</option>)}
                </select>
              </div>
              <small style={{ color: '#64748b' }}>The change is recorded on the timeline with your name.</small>
            </div>
            <div className="ld2-modal-footer">
              <button className="ld2-btn-cancel" onClick={() => setShowAssign(false)}>Cancel</button>
              <button className="ld2-btn-primary" disabled={assigning} onClick={saveReassign}>{assigning ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Demo Booking Modal */}
      {showDemoModal && (
        <div className="ld2-modal-overlay" onClick={() => setShowDemoModal(false)}>
          <div className="ld2-modal" onClick={e => e.stopPropagation()}>
            <div className="ld2-modal-header">
              <h3>{lead.demoBookedAt ? 'Reschedule Demo' : 'Book a Demo'}</h3>
              <button onClick={() => setShowDemoModal(false)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <div className="ld2-modal-body">
              <div className="ld2-form-group">
                <label>Demo Date & Time *</label>
                <input
                  type="datetime-local"
                  value={demoDate}
                  onChange={(e) => setDemoDate(e.target.value)}
                  min={new Date().toISOString().slice(0, 16)}
                />
              </div>
              <div className="ld2-form-group">
                <label>Notes (optional)</label>
                <textarea
                  rows={3}
                  value={demoNotes}
                  onChange={(e) => setDemoNotes(e.target.value)}
                  placeholder="Add any notes about this demo..."
                />
              </div>
              {lead.demoBookedAt && (
                <p style={{ fontSize: '0.8rem', color: '#6b7280' }}>
                  Currently booked: <strong>{formatDate(lead.demoBookedAt)}</strong>
                </p>
              )}
            </div>
            <div className="ld2-modal-footer">
              <button className="ld2-btn-cancel" onClick={() => setShowDemoModal(false)}>Cancel</button>
              <button className="ld2-btn-primary" onClick={handleSaveDemo} disabled={!demoDate || demoSaving}>
                {demoSaving ? 'Saving...' : 'Confirm Demo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Convert to Student Modal */}
      {showConvertModal && (
        <div className="ld2-modal-overlay" onClick={() => setShowConvertModal(false)}>
          <div className="ld2-modal" onClick={e => e.stopPropagation()}>
            <div className="ld2-modal-header">
              <h3>Convert to Student</h3>
              <button onClick={() => setShowConvertModal(false)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <div className="ld2-modal-body">
              <p style={{ color: '#6b7280', marginBottom: 16 }}>
                This will create a student account for <strong>{lead.name}</strong> using their email and the password below.
              </p>
              <div className="ld2-form-group">
                <label>Initial Password</label>
                <input
                  type="text"
                  value={convertPassword}
                  onChange={(e) => setConvertPassword(e.target.value)}
                  placeholder="Welcome@123"
                />
              </div>
            </div>
            <div className="ld2-modal-footer">
              <button className="ld2-btn-cancel" onClick={() => setShowConvertModal(false)}>Cancel</button>
              <button
                className="ld2-btn-primary"
                onClick={handleConvertToStudent}
                disabled={converting}
              >
                {converting ? 'Converting...' : 'Convert to Student'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Follow-up Modal */}
      {showFollowUpModal && (
        <div className="ld2-modal-overlay" onClick={() => setShowFollowUpModal(false)}>
          <div className="ld2-modal" onClick={e => e.stopPropagation()}>
            <div className="ld2-modal-header">
              <h3>Schedule Follow-up</h3>
              <button onClick={() => setShowFollowUpModal(false)}>
                <i className="bi bi-x-lg"></i>
              </button>
            </div>
            <div className="ld2-modal-body">
              <div className="ld2-quick-dates">
                {[
                  { label: 'Today', days: 0 },
                  { label: 'Tomorrow', days: 1 },
                  { label: 'In 3 days', days: 3 },
                  { label: 'Next week', days: 7 }
                ].map(opt => {
                  const date = new Date();
                  date.setDate(date.getDate() + opt.days);
                  date.setHours(10, 0, 0, 0);
                  const dateStr = date.toISOString().slice(0, 16);
                  return (
                    <button
                      key={opt.label}
                      className={followUpDate === dateStr ? 'active' : ''}
                      onClick={() => setFollowUpDate(dateStr)}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="ld2-form-group">
                <label>Or pick a date & time</label>
                <input
                  type="datetime-local"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                />
              </div>
            </div>
            <div className="ld2-modal-footer">
              <button className="ld2-btn-cancel" onClick={() => setShowFollowUpModal(false)}>Cancel</button>
              <button className="ld2-btn-primary" onClick={handleSaveFollowUp}>Schedule</button>
            </div>
          </div>
        </div>
      )}

      <StageChangeDialog
        open={stageDialog.open}
        onClose={() => setStageDialog({ open: false, stageId: null })}
        leadIds={[lead._id]}
        initialStageId={stageDialog.stageId}
        currentStageId={typeof lead.stageId === 'object' ? lead.stageId?._id : lead.stageId}
        currentSubStageId={lead.subStageId?._id || null}
        onDone={(_outcome, message) => { showToast(message); fetchData(); }}
      />
    </div>
  );
};

export default LeadDetailV2;
