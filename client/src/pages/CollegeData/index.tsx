import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks';
import { userCan } from '../../utils/permissions';
import { collegeDataApi, Overview } from '../../api/collegeDataApi';
import ContactsTab from './ContactsTab';
import CollegesTab from './CollegesTab';
import ImportTab from './ImportTab';
import UploadsTab from './UploadsTab';
import SendTab from './SendTab';
import SettingsTab from './SettingsTab';
import '../Employees/employees.css';
import '../Employees/Incentives/incentives.css';
import './collegeData.css';

export const useCollegePerms = () => {
  const { user } = useAuth();
  return {
    canManage: userCan(user, ['manage_college_data'], ['TENANT_ADMIN']),
    canSend: userCan(user, ['send_college_messages'], ['TENANT_ADMIN']),
    canExport: userCan(user, ['export_college_data'], ['TENANT_ADMIN']),
  };
};

type TabKey = 'contacts' | 'colleges' | 'add' | 'uploads' | 'send' | 'settings';

/** College Data: colleges, their students' contacts, uploads, WhatsApp sends. Design: docs/design/college-data.md. */
const CollegeData: React.FC = () => {
  const perms = useCollegePerms();
  const [params, setParams] = useSearchParams();
  const [ov, setOv] = useState<Overview | null>(null);
  const [version, setVersion] = useState(0);
  const tabs: { k: TabKey; label: string; show: boolean }[] = [
    { k: 'contacts', label: '👥 Contacts', show: true },
    { k: 'colleges', label: '🏫 Colleges', show: true },
    { k: 'add', label: '➕ Add data', show: perms.canManage },
    { k: 'uploads', label: '📥 Uploads', show: true },
    { k: 'send', label: '💬 Send WhatsApp', show: true },
    { k: 'settings', label: '⚙️ Settings & API', show: true },
  ];
  const tab = (tabs.find((t) => t.k === params.get('tab') && t.show)?.k || 'contacts') as TabKey;
  const go = (k: TabKey, extra: Record<string, string> = {}) => setParams({ tab: k, ...extra });
  const refresh = () => setVersion((v) => v + 1);

  useEffect(() => { collegeDataApi.overview().then(setOv).catch(() => undefined); }, [version]);

  return (
    <div className="emp-page cd-page">
      <div className="emp-head">
        <div>
          <h1>College Data</h1>
          <p className="emp-sub">College students' contacts, kept apart from leads, for WhatsApp updates, course launches and wishes.</p>
        </div>
        {perms.canManage && <button type="button" className="emp-btn" onClick={() => go('add')}>➕ Add data</button>}
      </div>
      {ov && (
        <div className="emp-grid c4 cd-stats">
          <div className="emp-stat"><b>{ov.contacts.toLocaleString('en-IN')}</b><span>contacts in {ov.colleges} college{ov.colleges === 1 ? '' : 's'}</span></div>
          <div className="emp-stat"><b>{ov.contacted30.toLocaleString('en-IN')}</b><span>contacted in the last 30 days</span></div>
          <div className="emp-stat"><b>{ov.never.toLocaleString('en-IN')}</b><span>never contacted</span></div>
          <div className="emp-stat"><b>{ov.converted.toLocaleString('en-IN')}</b><span>converted to leads · {ov.optedOut} opted out</span></div>
        </div>
      )}
      <div className="emp-tabs">
        {tabs.filter((t) => t.show).map((t) => (
          <button key={t.k} type="button" className={`emp-tab ${tab === t.k ? 'on' : ''}`} onClick={() => go(t.k)}>{t.label}</button>
        ))}
      </div>
      {tab === 'contacts' && <ContactsTab key={version} perms={perms} initialCollege={params.get('college') || ''} initialUpload={params.get('upload') || ''} onChanged={refresh} />}
      {tab === 'colleges' && <CollegesTab key={version} perms={perms} onOpen={(id) => go('contacts', { college: id })} onChanged={refresh} />}
      {tab === 'add' && perms.canManage && <ImportTab onDone={(importId) => { refresh(); go('uploads', { open: importId }); }} />}
      {tab === 'uploads' && <UploadsTab key={version} perms={perms} openId={params.get('open') || ''} onShow={(id) => go('contacts', { upload: id })} onChanged={refresh} />}
      {tab === 'send' && <SendTab perms={perms} />}
      {tab === 'settings' && <SettingsTab perms={perms} />}
    </div>
  );
};

export default CollegeData;
