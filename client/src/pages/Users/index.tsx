import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { userApi, roleApi, batchApi } from '../../api';
import { studentProfileAPI } from '../../api/studentProfileAPI';
import { Button, Modal, Input, Alert, Spinner } from '../../components/common';
import { User, Role } from '../../types';
import { useAuth } from '../../hooks';
import { userCan } from '../../utils/permissions';
import './UsersPage.css';

interface Batch {
  _id: string;
  name: string;
  isActive?: boolean;
}

const FILTER_KEY = 'usersPage.filters.v1';

type StudentStatus = 'active' | 'inactive' | 'discontinued' | 'completed';
const STATUS_LABEL: Record<StudentStatus, string> = { active: 'Active', inactive: 'Inactive', discontinued: 'Discontinued', completed: 'Course completed' };
const STATUS_REASONS = ['Fees / financial', 'Got a job', 'Personal / family', 'Health', 'Relocated', 'Not interested', 'Joined another institute', 'Never attended', 'Other'];
const COMPLETED_REASONS = ['Course finished', 'Placed', 'Batch closed', 'Other'];
const reasonsFor = (s: StudentStatus) => (s === 'completed' ? COMPLETED_REASONS : STATUS_REASONS);
const STATUS_HINT: [StudentStatus, string][] = [
  ['active', 'Attending classes. Can log in.'],
  ['completed', 'Finished the course. Can still log in until access ends.'],
  ['inactive', 'Never really came to classes. Login off.'],
  ['discontinued', 'Joined, then stopped coming. Login off.'],
];
// Login on = Active (or Course completed). Login off = Discontinued when marked so, otherwise Inactive (incl. deleted).
const effectiveStatus = (u: any): StudentStatus => (u.isActive
  ? (u.studentStatus === 'completed' ? 'completed' : 'active')
  : (u.studentStatus === 'discontinued' ? 'discontinued' : 'inactive'));
const DAY_MS = 86_400_000;
/** LMS access window state for a student row: ended / ending within 30 days / fine. */
const accessState = (u: any): 'ended' | 'soon' | 'ok' | 'none' => {
  if (!u.accessEndsAt || !u.isActive) return 'none'; // login already off (Inactive/Discontinued): the access date means nothing
  const left = new Date(u.accessEndsAt).getTime() - Date.now();
  return left < 0 ? 'ended' : left <= 30 * DAY_MS ? 'soon' : 'ok';
};
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

const UsersPage: React.FC = () => {
  const navigate = useNavigate();
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [warning, setWarning] = useState<{ message: string; setupLink?: string; title?: string; ok?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  // Filters survive opening a user and coming back (per browser tab).
  const saved = useMemo(() => { try { return JSON.parse(sessionStorage.getItem(FILTER_KEY) || 'null') || {}; } catch { return {}; } }, []);
  const [searchTerm, setSearchTerm] = useState<string>(saved.searchTerm ?? '');
  const [batchFilter, setBatchFilter] = useState<string>(saved.batchFilter ?? 'all');
  const [roleFilter, setRoleFilter] = useState<string>(saved.roleFilter ?? 'all');
  // Deleted users are soft-deleted (inactive), so the list defaults to active people only.
  const [activeFilter, setActiveFilter] = useState<'all' | StudentStatus>(saved.activeFilter ?? 'active');
  const [accessFilter, setAccessFilter] = useState<'all' | 'soon' | 'ended'>(saved.accessFilter ?? 'all');
  // Several students at once: tick rows, then "Change status".
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false);
  // Extend access
  const [accessUser, setAccessUser] = useState<any | null>(null);
  const [accessForm, setAccessForm] = useState<{ until: string; reason: string }>({ until: '', reason: '' });
  const [accessSaving, setAccessSaving] = useState(false);
  const [accessError, setAccessError] = useState('');
  const { user: me } = useAuth();
  const canChangeStatus = userCan(me as any, ['change_student_status'], ['TENANT_ADMIN']);
  const [statusUser, setStatusUser] = useState<User | null>(null);
  const [statusForm, setStatusForm] = useState<{ status: StudentStatus; date: string; reason: string; note: string }>({ status: 'discontinued', date: '', reason: '', note: '' });
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState<number>(saved.currentPage ?? 1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(saved.itemsPerPage ?? 20);

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteFormData, setInviteFormData] = useState({ email: '', firstName: '', lastName: '', mobileNumber: '', batchId: '', role: 'STUDENT', customRoleId: '' });
  const [invitingStudent, setInvitingStudent] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [inviteWarning, setInviteWarning] = useState<{ message: string; setupLink?: string } | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createFormData, setCreateFormData] = useState({ email: '', firstName: '', lastName: '', role: 'INSTRUCTOR', customRoleId: '' });
  const [creatingUser, setCreatingUser] = useState(false);
  const [createModalError, setCreateModalError] = useState('');

  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [selectedRole, setSelectedRole] = useState('');
  const [selectedCustomRoleId, setSelectedCustomRoleId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [bulkSending, setBulkSending] = useState(false);

  useEffect(() => { fetchData(); }, []);

  useEffect(() => {
    try { sessionStorage.setItem(FILTER_KEY, JSON.stringify({ searchTerm, batchFilter, roleFilter, activeFilter, accessFilter, currentPage, itemsPerPage })); } catch { /* storage unavailable */ }
  }, [searchTerm, batchFilter, roleFilter, activeFilter, accessFilter, currentPage, itemsPerPage]);

  // The Add User / Bulk Actions / row menus are <details>: close them on any outside click
  // or after picking an item.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      document.querySelectorAll('.users-page details[open]').forEach(d => { if (!d.contains(target)) d.removeAttribute('open'); });
    };
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement).closest?.('.users-page details[open] > div button');
      if (btn) btn.closest('details')?.removeAttribute('open');
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') document.querySelectorAll('.users-page details[open]').forEach(d => d.removeAttribute('open')); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); };
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [usersRes, rolesRes, batchesRes] = await Promise.all([userApi.getUsers('lms'), roleApi.getRoles(), batchApi.getBatches()]);
      setUsers(usersRes.data || []);
      setRoles(rolesRes.data || []);
      setBatches(batchesRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch data');
    } finally {
      setLoading(false);
    }
  };

  const prettyRole = (r: string) => r === 'SUPER_ADMIN' ? 'Super Admin' : r === 'TENANT_ADMIN' ? 'Tenant Admin' : r.charAt(0) + r.slice(1).toLowerCase();
  const formatJoined = (d?: string) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const currentUser: any = (() => { try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; } })();
  const batchName = (user: User) => user.batchName || batches.find(b => b._id === user.batchId)?.name || '—';

  // Summary cards count active accounts only — inactive/deleted people are not "users" any more.
  const stats = useMemo(() => {
    const active = users.filter(u => u.isActive !== false);
    return {
      total: active.length,
      inactive: users.length - active.length,
      students: active.filter(u => u.role === 'STUDENT').length,
      trainers: active.filter(u => u.role === 'INSTRUCTOR').length,
      admins: active.filter(u => ['SUPER_ADMIN', 'TENANT_ADMIN'].includes(u.role)).length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => users.filter(user => {
    const haystack = `${user.firstName} ${user.lastName} ${user.email} ${user.phone || ''}`.toLowerCase();
    const matchesSearch = haystack.includes(searchTerm.trim().toLowerCase());
    const matchesBatch = batchFilter === 'all' || user.batchId === batchFilter || ((user as any).placementBatchIds || []).map(String).includes(batchFilter);
    const matchesRole = roleFilter === 'all' || user.role === roleFilter;
    const matchesActive = activeFilter === 'all' || effectiveStatus(user) === activeFilter;
    const matchesAccess = accessFilter === 'all' || accessState(user) === accessFilter;
    return matchesSearch && matchesBatch && matchesRole && matchesActive && matchesAccess;
  }), [users, searchTerm, batchFilter, roleFilter, activeFilter, accessFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedUsers = filteredUsers.slice(startIndex, endIndex);

  // Reset to page 1 when a filter changes — but not on the first render, so a restored page sticks.
  const filterSig = `${searchTerm}|${batchFilter}|${roleFilter}|${activeFilter}`;
  const lastSig = useRef(filterSig);
  useEffect(() => { if (lastSig.current !== filterSig) { lastSig.current = filterSig; setCurrentPage(1); } }, [filterSig]);
  useEffect(() => { if (currentPage > totalPages) setCurrentPage(totalPages); }, [currentPage, totalPages]);

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) setCurrentPage(page);
  };

  const openEditModal = (user: User) => {
    setEditingUser(user);
    setSelectedRole(user.role);
    setSelectedCustomRoleId(user.customRoleId || '');
    setIsRoleModalOpen(true);
  };

  const closeRoleModal = () => {
    setIsRoleModalOpen(false);
    setEditingUser(null);
    setSelectedRole('');
    setSelectedCustomRoleId('');
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      /* Export exactly what the screen is showing. */
      await userApi.exportUsers({
        search: searchTerm, role: roleFilter, status: activeFilter, batchId: batchFilter, scope: 'lms',
      });
    }
    catch (e: any) { setError(e?.message || 'Failed to export users'); }
    finally { setExporting(false); }
  };

  const handleBulkReminders = async () => {
    if (!window.confirm('Email every student with an incomplete profile a checklist of their missing items?')) return;
    setBulkSending(true);
    try {
      const res = await studentProfileAPI.sendBulkProfileReminders();
      setSuccess(res.message || 'Reminders are being sent.');
    } catch (e: any) {
      setError(e?.response?.data?.message || 'Failed to send reminders.');
    } finally { setBulkSending(false); }
  };

  const closeInviteModal = () => {
    setIsInviteModalOpen(false);
    setInviteFormData({ email: '', firstName: '', lastName: '', mobileNumber: '', batchId: '', role: 'STUDENT', customRoleId: '' });
    setInviteError(''); setInviteSuccess(''); setInviteWarning(null);
  };

  const closeCreateModal = () => {
    setIsCreateModalOpen(false); setCreateModalError('');
    setCreateFormData({ email: '', firstName: '', lastName: '', role: 'INSTRUCTOR', customRoleId: '' });
  };

  const handleInviteFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setInviteFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  const handleCreateFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setCreateFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));

  const handleInviteStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteFormData.email || !inviteFormData.firstName || !inviteFormData.lastName) { setInviteError('Email, First Name, and Last Name are required'); return; }
    try {
      setInvitingStudent(true); setInviteError(''); setInviteSuccess(''); setInviteWarning(null);
      const result = await userApi.inviteStudent(inviteFormData.email, inviteFormData.firstName, inviteFormData.lastName, inviteFormData.batchId || undefined, inviteFormData.role || undefined, inviteFormData.customRoleId || undefined, inviteFormData.mobileNumber || undefined);
      if (result.emailSent) setInviteSuccess(`Student invited successfully. Welcome email sent to ${inviteFormData.email}`);
      else {
        setInviteSuccess(`Student account created for ${inviteFormData.email}`);
        setInviteWarning({ message: `Email could not be sent: ${result.emailError || 'Unknown error'}`, setupLink: result.data?.setupLink });
      }
      fetchData();
    } catch (err: any) { setInviteError(err.message || 'Failed to invite student'); }
    finally { setInvitingStudent(false); }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createFormData.email || !createFormData.firstName || !createFormData.lastName) { setCreateModalError('Email, First Name, and Last Name are required'); return; }
    try {
      setCreatingUser(true); setCreateModalError('');
      const tempPassword = Math.random().toString(36).slice(-12);
      await userApi.createUser(createFormData.email, createFormData.firstName, createFormData.lastName, tempPassword, createFormData.role, createFormData.customRoleId || undefined);
      setSuccess(`User created successfully. Role: ${prettyRole(createFormData.role)}`);
      closeCreateModal(); fetchData();
    } catch (err: any) { setCreateModalError(err.message || 'Failed to create user'); }
    finally { setCreatingUser(false); }
  };

  const handleRoleChange = async () => {
    if (!editingUser || !selectedRole) return;
    try {
      setSubmitting(true); setError('');
      await userApi.updateUserRole(editingUser._id, selectedRole, selectedCustomRoleId || null);
      setSuccess('User role updated successfully');
      setUsers(prev => prev.map(u => u._id === editingUser._id ? { ...u, role: selectedRole, customRoleId: selectedCustomRoleId || undefined } : u));
      closeRoleModal();
    } catch (err: any) { setError(err.message || 'Failed to update role'); }
    finally { setSubmitting(false); }
  };

  const handleActivateUser = async (user: User) => {
    try { await userApi.activateUser(user._id); setSuccess('User activated successfully'); await fetchData(); }
    catch (err: any) { setError(err.message || 'Failed to activate user'); }
  };

  const handleDeactivateUser = async (user: User) => {
    if (!window.confirm(`Deactivate ${user.firstName} ${user.lastName}?`)) return;
    try { await userApi.deactivateUser(user._id); setSuccess('User deactivated successfully'); await fetchData(); }
    catch (err: any) { setError(err.message || 'Failed to deactivate user'); }
  };

  /** Invite again: the first setup link lasts 24 hours, and inviting the same email twice is refused. */
  const handleResendInvite = async (user: User) => {
    if (!window.confirm(`Send ${user.firstName} ${user.lastName} a new login link?\n\nIt goes to ${user.email} and works for 24 hours. Their current password (if any) keeps working until they use it.`)) return;
    setError(''); setSuccess(''); setWarning(null); setCopied(false);
    try {
      const r = await userApi.resendInvite(user._id);
      const seen = r.data?.lastLoginAt ? ` Note: they last logged in on ${new Date(r.data.lastLoginAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.` : '';
      setWarning(r.emailSent
        ? { ok: true, title: 'Login link sent', message: `Emailed to ${r.data.email}. It works for 24 hours; ask them to check spam too.${seen} You can also copy the link and send it on WhatsApp.`, setupLink: r.data.setupLink }
        : { title: 'Email could not be sent', message: `${r.emailError || 'Unknown error'}. Copy the link below and send it to them on WhatsApp — it works for 24 hours.${seen}`, setupLink: r.data.setupLink });
    } catch (err: any) { setError(err.message || 'Failed to resend the invite'); }
  };

  const handleDeleteUser = async (user: User) => {
    if (!window.confirm(`Delete ${user.firstName} ${user.lastName}? This action cannot be undone.`)) return;
    try { await userApi.deleteUser(user._id); setSuccess('User deleted successfully'); setUsers(prev => prev.filter(u => u._id !== user._id)); }
    catch (err: any) { setError(err.message || 'Failed to delete user'); }
  };

  const openStatusModal = (user: User) => {
    const cur = effectiveStatus(user);
    setStatusUser(user);
    setBulkStatusOpen(false);
    setStatusError('');
    setStatusForm({ status: cur === 'active' ? 'completed' : 'active', date: todayISO(), reason: '', note: '' });
  };
  const openBulkStatus = () => {
    setStatusUser(null);
    setBulkStatusOpen(true);
    setStatusError('');
    setStatusForm({ status: 'completed', date: todayISO(), reason: '', note: '' });
  };
  const closeStatusModal = () => { setStatusUser(null); setBulkStatusOpen(false); };
  const saveStatus = async () => {
    if (!statusUser && !bulkStatusOpen) return;
    if (statusForm.status !== 'active' && !statusForm.reason) { setStatusError('Pick a reason'); return; }
    setStatusSaving(true); setStatusError('');
    const body = { status: statusForm.status, date: statusForm.date || undefined, reason: statusForm.reason || undefined, note: statusForm.note || undefined };
    try {
      if (bulkStatusOpen) {
        const ids = Array.from(picked);
        const res = await userApi.setStudentStatusMany({ userIds: ids, ...body });
        setSuccess(`${res.data?.updated ?? ids.length} student(s) marked ${STATUS_LABEL[statusForm.status]}`);
        setPicked(new Set());
        setBulkStatusOpen(false);
        fetchData();
      } else if (statusUser) {
        const res = await userApi.setStudentStatus(statusUser._id, body);
        const updated = res.data || {};
        setUsers(prev => prev.map(u => (u._id === statusUser._id ? { ...u, ...updated } : u)));
        setSuccess(`${statusUser.firstName} ${statusUser.lastName} is now ${STATUS_LABEL[statusForm.status]}`);
        setStatusUser(null);
      }
    } catch (err: any) { setStatusError(err.message || 'Failed to change status'); }
    finally { setStatusSaving(false); }
  };

  const openAccessModal = (user: any) => {
    setAccessUser(user);
    setAccessError('');
    const base = user.accessEndsAt ? new Date(user.accessEndsAt) : new Date();
    const suggest = new Date(Math.max(base.getTime(), Date.now()) + 90 * DAY_MS);
    suggest.setMinutes(suggest.getMinutes() - suggest.getTimezoneOffset());
    setAccessForm({ until: suggest.toISOString().slice(0, 10), reason: '' });
  };
  const saveAccess = async (reset = false) => {
    if (!accessUser) return;
    if (!accessForm.reason.trim()) { setAccessError('Write why (for example: student asked, placement still in progress)'); return; }
    if (!reset && !accessForm.until) { setAccessError('Pick the new end date'); return; }
    setAccessSaving(true); setAccessError('');
    try {
      const res = await userApi.setStudentAccess(accessUser._id, { until: reset ? null : accessForm.until, reason: accessForm.reason.trim() });
      const updated = res.data || {};
      setUsers(prev => prev.map(u => (u._id === accessUser._id ? { ...u, ...updated } : u)));
      setSuccess(`${accessUser.firstName} ${accessUser.lastName}: access ${reset ? 'back to the default window' : 'extended'} — until ${formatJoined(updated.accessEndsAt)}`);
      setAccessUser(null);
    } catch (err: any) { setAccessError(err.message || 'Failed to change access'); }
    finally { setAccessSaving(false); }
  };
  const togglePick = (id: string) => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (loading) return <Spinner fullScreen />;

  const statCards = [
    { label: 'Total Users', value: stats.total, icon: 'people', tone: 'navy', note: stats.inactive ? `Active accounts · ${stats.inactive} inactive hidden` : 'Active accounts' },
    { label: 'Students', value: stats.students, icon: 'mortarboard', tone: 'teal', note: `${stats.total ? Math.round(stats.students / stats.total * 100) : 0}% of users` },
    { label: 'Trainers', value: stats.trainers, icon: 'person-workspace', tone: 'purple', note: 'Instructor accounts' },
    { label: 'Admins', value: stats.admins, icon: 'shield-check', tone: 'amber', note: 'Platform & tenant admins' },
  ];

  return (
    <div className="users-page">
      <div className="users-header">
        <div><h1>Users</h1><p>Manage students, instructors and administrators</p></div>
        <details className="add-user-menu">
          <summary><i className="bi bi-plus-lg" /> Add User <i className="bi bi-chevron-down" /></summary>
          <div className="add-user-menu-panel">
            <button onClick={() => setIsInviteModalOpen(true)}><i className="bi bi-envelope-plus" /><span><strong>Invite Student</strong><small>Send setup instructions by email</small></span></button>
            <button onClick={() => setIsCreateModalOpen(true)}><i className="bi bi-person-plus" /><span><strong>Create User</strong><small>Create staff, trainer or admin</small></span></button>
            <button onClick={() => navigate('/bulk-upload')}><i className="bi bi-file-earmark-arrow-up" /><span><strong>Bulk Upload</strong><small>Import multiple users</small></span></button>
          </div>
        </details>
      </div>

      <section className="users-stats" aria-label="User summary">
        {statCards.map(card => <article className="user-stat-card" key={card.label}>
          <span className={`user-stat-icon ${card.tone}`}><i className={`bi bi-${card.icon}`} /></span>
          <div><span>{card.label}</span><strong>{card.value.toLocaleString('en-IN')}</strong><small>{card.note}</small></div>
        </article>)}
      </section>

      {error && <Alert type="error" message={error} onClose={() => setError('')} />}
      {success && <Alert type="success" message={success} onClose={() => setSuccess('')} />}
      {warning && <div className={`users-warning${warning.ok ? ' ok' : ''}`} role="status"><i className={`bi ${warning.ok ? 'bi-envelope-check' : 'bi-exclamation-triangle'}`} /><div><strong>{warning.title || 'Email delivery issue'}</strong><span>{warning.message}</span>{warning.setupLink && <button onClick={() => { navigator.clipboard.writeText(warning.setupLink || ''); setCopied(true); }}>{copied ? 'Copied ✓' : 'Copy setup link'}</button>}</div><button className="icon-button" aria-label="Close" onClick={() => { setWarning(null); setCopied(false); }}><i className="bi bi-x-lg" /></button></div>}

      <div className="users-toolbar">
        <div className="users-search"><i className="bi bi-search" /><input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Search by name, email or mobile..." /></div>
        <div className={`filters-cluster ${showFilters ? 'mobile-open' : ''}`}>
          <label><span>Role</span><select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}><option value="all">All Roles</option>{Array.from(new Set(users.map(u => u.role))).map(r => <option value={r} key={r}>{prettyRole(r)}</option>)}</select></label>
          <label><span>Status</span><select value={activeFilter} onChange={e => setActiveFilter(e.target.value as any)}><option value="all">All Status</option><option value="active">Active</option><option value="completed">Course completed</option><option value="inactive">Inactive</option><option value="discontinued">Discontinued</option></select></label>
          <label><span>LMS access</span><select value={accessFilter} onChange={e => { setAccessFilter(e.target.value as any); setCurrentPage(1); }}><option value="all">Any</option><option value="soon">Ending in 30 days</option><option value="ended">Ended</option></select></label>
          <label><span>Batch</span><select value={batchFilter} onChange={e => setBatchFilter(e.target.value)}><option value="all">All Batches</option>{batches.map(b => <option value={b._id} key={b._id}>{b.name}</option>)}</select></label>
        </div>
        <button className="mobile-filter-button" onClick={() => setShowFilters(v => !v)}><i className="bi bi-funnel" /> Filters</button>
        <div className="toolbar-actions">
          <button className="secondary-action" onClick={handleExport} disabled={exporting}><i className="bi bi-download" /> {exporting ? 'Exporting...' : 'Export'}</button>
          <details className="bulk-menu"><summary>Bulk Actions <i className="bi bi-chevron-down" /></summary><div><button onClick={handleBulkReminders} disabled={bulkSending}><i className="bi bi-envelope-check" /> {bulkSending ? 'Sending...' : 'Email incomplete profiles'}</button><button onClick={() => navigate('/bulk-upload')}><i className="bi bi-file-earmark-arrow-up" /> Bulk upload users</button></div></details>
        </div>
      </div>

      <section className="users-list-card">
        <div className="users-list-head"><h2>Users <span>({filteredUsers.length})</span></h2>{canChangeStatus && picked.size > 0
          ? <span className="users-picked-bar"><b>{picked.size} selected</b><button onClick={openBulkStatus}><i className="bi bi-person-lines-fill" /> Change status</button><button className="ghost" onClick={() => setPicked(new Set())}>Clear</button></span>
          : <span>{filteredUsers.length} users found</span>}</div>
        {filteredUsers.length === 0 ? <div className="users-empty"><i className="bi bi-people" /><strong>No users found</strong><span>Try changing your search or filters.</span></div> : <>
          <div className="users-table-wrap">
            <table className="users-table">
              <thead><tr>{canChangeStatus && <th className="pick-col"><input type="checkbox" aria-label="Select all students on this page" checked={paginatedUsers.some(u => u.role === 'STUDENT') && paginatedUsers.filter(u => u.role === 'STUDENT').every(u => picked.has(u._id))} onChange={e => { const on = e.target.checked; setPicked(prev => { const n = new Set(prev); paginatedUsers.filter(u => u.role === 'STUDENT').forEach(u => (on ? n.add(u._id) : n.delete(u._id))); return n; }); }} /></th>}<th>User</th><th>Contact</th><th>Role</th><th>Batch</th><th>Status</th><th>Joined / Access</th><th className="actions-col">Actions</th></tr></thead>
              <tbody>{paginatedUsers.map(user => <tr key={user._id} className={!user.isActive ? 'inactive-row' : ''}>
                {canChangeStatus && <td className="pick-col">{user.role === 'STUDENT' && <input type="checkbox" aria-label={`Select ${user.firstName} ${user.lastName}`} checked={picked.has(user._id)} onChange={() => togglePick(user._id)} />}</td>}
                <td data-label="User"><div className="user-identity"><span className="avatar">{(user.firstName?.[0] || '')}{(user.lastName?.[0] || '')}</span><div><button className={user.role === 'STUDENT' ? 'name-link' : 'plain-name'} onClick={() => user.role === 'STUDENT' && navigate(`/users/${user._id}`, { state: { user } })}>{user.firstName} {user.lastName}</button><small>{user.email}{currentUser && (currentUser._id === user._id || currentUser.id === user._id) && <span className="you-badge">You</span>}</small>{user.role === 'STUDENT' && user.completeness != null && <small className="completion">{user.completeness}% profile complete</small>}</div></div></td>
                <td data-label="Contact"><div className="contact-cell"><span><i className="bi bi-envelope" />{user.email}</span>{user.phone && <span><i className="bi bi-telephone" />{user.phone}</span>}</div></td>
                <td data-label="Role"><span className={`role-badge ${user.role.toLowerCase()}`}>{prettyRole(user.role)}</span>{user.customRoleId && <span className="role-badge custom">{roles.find(r => r._id === user.customRoleId)?.name || 'Custom'}</span>}{(user as { employeeCode?: string }).employeeCode && <span className="role-badge employee" title="This login belongs to an employee. They can open the Employee Portal.">Employee · {(user as { employeeCode?: string }).employeeCode}</span>}</td>
                <td data-label="Batch"><span className="batch-cell">{batchName(user)}</span>{((user as any).placementBatchIds || []).map((id: string) => { const pb = batches.find(b => b._id === String(id)); return pb ? <span key={id} className="placement-chip" title="Placement batch (home batch unchanged)">🎯 {pb.name}</span> : null; })}</td>
                <td data-label="Status"><StatusBadge user={user} fmt={formatJoined} /></td>
                <td data-label="Joined / Access"><span className="joined-cell">{formatJoined((user as any).accessStart || user.createdAt)}</span>{accessState(user) !== 'none' && <small className={`access-cell ${accessState(user)}`} title="LMS access ends (365 days from first joining unless extended)">{accessState(user) === 'ended' ? 'Access ended ' : 'Access until '}{formatJoined((user as any).accessEndsAt)}</small>}</td>
                <td data-label="Actions" className="actions-col"><details className="row-actions"><summary aria-label={`Actions for ${user.firstName} ${user.lastName}`}><i className="bi bi-three-dots-vertical" /></summary><div>{user.role === 'STUDENT' && <button onClick={() => navigate(`/users/${user._id}`, { state: { user } })}><i className="bi bi-eye" /> View details</button>}<button onClick={() => openEditModal(user)}><i className="bi bi-person-gear" /> Change role</button>{user.isActive && user.role !== 'SUPER_ADMIN' && <button onClick={() => handleResendInvite(user)}><i className="bi bi-envelope-arrow-up" /> Resend invite</button>}{user.role === 'STUDENT' && canChangeStatus && accessState(user) !== 'none' && <button onClick={() => openAccessModal(user)}><i className="bi bi-calendar-plus" /> Extend access</button>}{user.role === 'STUDENT' && canChangeStatus ? <button onClick={() => openStatusModal(user)}><i className="bi bi-person-lines-fill" /> Change status</button> : user.isActive ? <button onClick={() => handleDeactivateUser(user)}><i className="bi bi-person-dash" /> Deactivate</button> : <button onClick={() => handleActivateUser(user)}><i className="bi bi-person-check" /> Activate</button>}<button className="danger" onClick={() => handleDeleteUser(user)}><i className="bi bi-trash3" /> Delete</button></div></details></td>
              </tr>)}</tbody>
            </table>
          </div>

          <div className="users-pagination"><span>Showing {startIndex + 1} to {Math.min(endIndex, filteredUsers.length)} of {filteredUsers.length} users</span><div className="pagination-actions"><button onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage === 1}><i className="bi bi-chevron-left" /></button>{Array.from({ length: Math.min(5, totalPages) }, (_, i) => { const page = totalPages <= 5 ? i + 1 : Math.min(Math.max(currentPage - 2, 1), totalPages - 4) + i; return <button key={page} className={page === currentPage ? 'active' : ''} onClick={() => handlePageChange(page)}>{page}</button>; })}<button onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage === totalPages}><i className="bi bi-chevron-right" /></button><select value={itemsPerPage} onChange={e => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}><option value={10}>10 / page</option><option value={20}>20 / page</option><option value={25}>25 / page</option><option value={50}>50 / page</option></select></div></div>
        </>}
      </section>

      <Modal isOpen={isInviteModalOpen} onClose={closeInviteModal} title="Invite New Student" size="medium">
        <form onSubmit={handleInviteStudent} className="invite-form">
          {inviteError && <Alert type="error" message={inviteError} onClose={() => setInviteError('')} />}
          {inviteSuccess && <Alert type="success" message={inviteSuccess} onClose={() => setInviteSuccess('')} />}
          {inviteWarning && <div className="soft-warning"><i className="bi bi-exclamation-triangle" /><span>{inviteWarning.message}</span>{inviteWarning.setupLink && <code>{inviteWarning.setupLink}</code>}</div>}
          {!inviteSuccess ? <>
            <div className="form-info"><i className="bi bi-info-circle" /><span>A welcome email with setup instructions will be sent to the student.</span></div>
            <Input type="text" name="firstName" label="First Name *" placeholder="John" value={inviteFormData.firstName} onChange={handleInviteFormChange} required />
            <Input type="text" name="lastName" label="Last Name *" placeholder="Doe" value={inviteFormData.lastName} onChange={handleInviteFormChange} required />
            <Input type="email" name="email" label="Email Address *" placeholder="john.doe@example.com" value={inviteFormData.email} onChange={handleInviteFormChange} required />
            <Input type="tel" name="mobileNumber" label="Mobile Number (Optional)" placeholder="+91 9876543210" value={inviteFormData.mobileNumber} onChange={handleInviteFormChange} />
            <div className="form-group"><label htmlFor="batch">Batch (Optional)</label><select id="batch" name="batchId" value={inviteFormData.batchId} onChange={handleInviteFormChange} className="form-select"><option value="">Select a batch</option>{batches.filter(b => (b as any).kind !== 'placement').map(batch => <option key={batch._id} value={batch._id}>{batch.name}</option>)}</select></div>
            <div className="form-group"><label htmlFor="inviteRole">Role</label><select id="inviteRole" name="role" value={inviteFormData.role} onChange={handleInviteFormChange} className="form-select"><option value="STUDENT">Student</option><option value="INSTRUCTOR">Instructor</option><option value="STAFF">Staff</option><option value="TENANT_ADMIN">Tenant Admin</option></select></div>
            {roles.length > 0 && <div className="form-group"><label htmlFor="inviteCustomRole">Custom Permission Role <span className="optional-label">(Optional)</span></label><select id="inviteCustomRole" name="customRoleId" value={inviteFormData.customRoleId} onChange={handleInviteFormChange} className="form-select"><option value="">Use default permissions</option>{roles.map(r => <option key={r._id} value={r._id}>{r.name} ({r.permissions.length} permissions)</option>)}</select></div>}
            <div className="modal-actions"><Button type="button" onClick={closeInviteModal} className="btn-secondary">Cancel</Button><Button type="submit" loading={invitingStudent} className="btn-primary">Send Invitation</Button></div>
          </> : <div className="modal-actions"><Button type="button" onClick={() => { setInviteSuccess(''); setInviteWarning(null); setInviteFormData({ email: '', firstName: '', lastName: '', mobileNumber: '', batchId: '', role: 'STUDENT', customRoleId: '' }); }} className="btn-secondary">Invite Another</Button><Button type="button" onClick={closeInviteModal} className="btn-primary">Done</Button></div>}
        </form>
      </Modal>

      <Modal isOpen={isCreateModalOpen} onClose={closeCreateModal} title="Create New User" size="medium">
        <form onSubmit={handleCreateUser} className="create-user-form">
          {createModalError && <Alert type="error" message={createModalError} onClose={() => setCreateModalError('')} />}
          <div className="form-info"><i className="bi bi-info-circle" /><span>Create staff, instructors or administrators. No email will be sent.</span></div>
          <Input type="text" name="firstName" label="First Name *" placeholder="Jane" value={createFormData.firstName} onChange={handleCreateFormChange} required />
          <Input type="text" name="lastName" label="Last Name *" placeholder="Smith" value={createFormData.lastName} onChange={handleCreateFormChange} required />
          <Input type="email" name="email" label="Email Address *" placeholder="jane.smith@example.com" value={createFormData.email} onChange={handleCreateFormChange} required />
          <div className="form-group"><label htmlFor="role">Role *</label><select id="role" name="role" value={createFormData.role} onChange={handleCreateFormChange} className="form-select" required><option value="STUDENT">Student</option><option value="INSTRUCTOR">Instructor</option><option value="STAFF">Staff</option><option value="TENANT_ADMIN">Tenant Admin</option></select></div>
          {roles.length > 0 && <div className="form-group"><label htmlFor="createCustomRole">Custom Permission Role <span className="optional-label">(Optional)</span></label><select id="createCustomRole" name="customRoleId" value={createFormData.customRoleId} onChange={handleCreateFormChange} className="form-select"><option value="">Use default permissions</option>{roles.map(r => <option key={r._id} value={r._id}>{r.name} ({r.permissions.length} permissions)</option>)}</select></div>}
          <div className="modal-actions"><Button type="button" onClick={closeCreateModal} className="btn-secondary">Cancel</Button><Button type="submit" loading={creatingUser} className="btn-primary">Create User</Button></div>
        </form>
      </Modal>

      <Modal isOpen={isRoleModalOpen} onClose={closeRoleModal} title="Change User Role" size="medium">
        {editingUser && <div className="role-modal-content"><div className="user-info"><strong>{editingUser.firstName} {editingUser.lastName}</strong><span>{editingUser.email}</span></div><div className="form-group"><label>Base Role</label><select value={selectedRole} onChange={e => setSelectedRole(e.target.value)} className="form-select"><option value="">Select a role</option><option value="STUDENT">Student</option><option value="INSTRUCTOR">Instructor</option><option value="STAFF">Staff</option><option value="TENANT_ADMIN">Tenant Admin</option></select></div><div className="form-group"><label>Custom Permission Role <span className="optional-label">(Optional)</span></label><select value={selectedCustomRoleId} onChange={e => setSelectedCustomRoleId(e.target.value)} className="form-select"><option value="">Use default permissions</option>{roles.map(r => <option key={r._id} value={r._id}>{r.name} ({r.permissions.length} permissions)</option>)}</select></div>{selectedCustomRoleId && selectedRole === 'STUDENT' && <p className="role-hint" style={{ margin: '-4px 0 12px', fontSize: 13, color: '#52637A', lineHeight: 1.5 }}>They keep the student pages and also get every page this role opens. For a team member, choose <b>Staff</b> as the base role so they see only the role's pages.</p>}{selectedCustomRoleId && <p style={{ margin: '0 0 12px', fontSize: 13, color: '#13784F', lineHeight: 1.5 }}>Takes effect straight away — their menu updates the next time they switch back to their tab.</p>}<div className="modal-actions"><Button type="button" onClick={closeRoleModal} className="btn-secondary">Cancel</Button><Button type="button" onClick={handleRoleChange} loading={submitting} className="btn-primary">Update Role</Button></div></div>}
      </Modal>

      <Modal isOpen={!!statusUser || bulkStatusOpen} onClose={closeStatusModal} title={bulkStatusOpen ? `Change status — ${picked.size} students` : 'Change Student Status'} size="medium">
        {(statusUser || bulkStatusOpen) && <div className="status-modal">
          {statusUser
            ? <div className="user-info"><strong>{statusUser.firstName} {statusUser.lastName}</strong><span>{statusUser.email} · now <b>{STATUS_LABEL[effectiveStatus(statusUser)]}</b></span></div>
            : <div className="user-info"><strong>{picked.size} students selected</strong><span>All of them get the same status, date and reason.</span></div>}
          <div className="status-options four">
            {STATUS_HINT.map(([k, hint]) => (
              <label key={k} className={`status-option ${statusForm.status === k ? 'on' : ''}`}>
                <input type="radio" name="student-status" checked={statusForm.status === k} onChange={() => setStatusForm(f => ({ ...f, status: k, reason: '' }))} />
                <span><span className={`status-badge ${k}`}>{STATUS_LABEL[k]}</span><small>{hint}</small></span>
              </label>
            ))}
          </div>
          <div className="status-fields">
            <label><span>{statusForm.status === 'active' ? 'Active from' : statusForm.status === 'completed' ? 'Completed on' : 'Since'}</span><input type="date" max={todayISO()} value={statusForm.date} onChange={e => setStatusForm(f => ({ ...f, date: e.target.value }))} /></label>
            {statusForm.status !== 'active' && <label><span>Reason *</span><select value={statusForm.reason} onChange={e => setStatusForm(f => ({ ...f, reason: e.target.value }))}><option value="">Select a reason</option>{reasonsFor(statusForm.status).map(r => <option key={r} value={r}>{r}</option>)}</select></label>}
          </div>
          {statusForm.status !== 'active' && <label className="status-note"><span>Note (optional)</span><textarea rows={2} maxLength={500} value={statusForm.note} onChange={e => setStatusForm(f => ({ ...f, note: e.target.value }))} placeholder="Anything the team should know" /></label>}
          {(statusForm.status === 'inactive' || statusForm.status === 'discontinued') && <p className="status-warn"><i className="bi bi-info-circle" /> The student cannot log in and is left out of attendance, reports and reminders. Switch back to Active any time.</p>}
          {statusForm.status === 'completed' && <p className="status-warn ok"><i className="bi bi-mortarboard" /> The student keeps LMS access until their access end date, stops getting inactivity reminders and is no longer held on the profile page.</p>}
          {statusUser && ((statusUser as any).studentStatusHistory || []).length > 0 && <div className="status-history">
            <span>History</span>
            <ul>{[...((statusUser as any).studentStatusHistory || [])].reverse().slice(0, 8).map((h: any, n: number) => <li key={n}><span className={`status-badge ${h.status}`}>{STATUS_LABEL[h.status as StudentStatus] || h.status}</span> {formatJoined(h.at)}{h.reason ? ` · ${h.reason}` : ''}{h.note ? ` — ${h.note}` : ''}</li>)}</ul>
          </div>}
          {statusError && <Alert type="error" message={statusError} />}
          <div className="modal-actions"><Button className="btn-secondary" onClick={closeStatusModal} disabled={statusSaving}>Cancel</Button><Button className="btn-primary" onClick={saveStatus} disabled={statusSaving}>{statusSaving ? 'Saving...' : 'Save status'}</Button></div>
        </div>}
      </Modal>

      <Modal isOpen={!!accessUser} onClose={() => setAccessUser(null)} title="LMS access" size="medium">
        {accessUser && <div className="status-modal">
          <div className="user-info"><strong>{accessUser.firstName} {accessUser.lastName}</strong><span>First joined {formatJoined(accessUser.accessStart)} · access {accessState(accessUser) === 'ended' ? 'ended' : 'until'} <b>{formatJoined(accessUser.accessEndsAt)}</b>{accessUser.accessUntil ? ' (extended)' : ' (default window)'}</span></div>
          <div className="status-fields">
            <label><span>New end date *</span><input type="date" value={accessForm.until} onChange={e => setAccessForm(f => ({ ...f, until: e.target.value }))} /></label>
          </div>
          <label className="status-note"><span>Why *</span><textarea rows={2} maxLength={300} value={accessForm.reason} onChange={e => setAccessForm(f => ({ ...f, reason: e.target.value }))} placeholder="e.g. Student asked — placement still in progress" /></label>
          <p className="status-warn ok"><i className="bi bi-info-circle" /> The student can log in until the end of that day. After it, login stops with “Your LMS access ended on …”. Nothing is deleted.</p>
          {(accessUser.accessHistory || []).length > 0 && <div className="status-history">
            <span>History</span>
            <ul>{[...(accessUser.accessHistory || [])].reverse().slice(0, 8).map((h: any, n: number) => <li key={n}>{formatJoined(h.at)}: {h.from ? formatJoined(h.from) : '—'} → <b>{h.to ? formatJoined(h.to) : '—'}</b> · {h.reason}</li>)}</ul>
          </div>}
          {accessError && <Alert type="error" message={accessError} />}
          <div className="modal-actions">{accessUser.accessUntil && <Button className="btn-secondary" onClick={() => saveAccess(true)} disabled={accessSaving}>Back to default window</Button>}<Button className="btn-secondary" onClick={() => setAccessUser(null)} disabled={accessSaving}>Cancel</Button><Button className="btn-primary" onClick={() => saveAccess(false)} disabled={accessSaving}>{accessSaving ? 'Saving...' : 'Save end date'}</Button></div>
        </div>}
      </Modal>
    </div>
  );
};

// Status chip; hovering an Inactive/Discontinued chip shows the reason, date and note.
const StatusBadge: React.FC<{ user: any; fmt: (d?: string) => string }> = ({ user, fmt }) => {
  const st = effectiveStatus(user);
  const tip = st !== 'active' && user.studentStatusReason
    ? `${user.studentStatusReason}${user.studentStatusAt ? ' · since ' + fmt(user.studentStatusAt) : ''}${user.studentStatusNote ? ' — ' + user.studentStatusNote : ''}`
    : undefined;
  return <span className={`status-badge ${st}`} title={tip}>{STATUS_LABEL[st]}</span>;
};

export default UsersPage;
