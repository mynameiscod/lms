import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProfileGate } from '../../contexts/ProfileGateContext';
import './ProfileGateWarning.css';

/**
 * Student Rules → Profile gate, the warning days (2026-12-11): before the lock starts, a student
 * whose placement details are missing sees the date and what is left, on every page.
 */
const KEY = 'profileGateWarning.hidden';

const ProfileGateWarning: React.FC = () => {
  const { gate } = useProfileGate();
  const { pathname } = useLocation();
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } });
  if (!gate?.warning || !gate.lockFrom || hidden) return null;
  const when = new Date(gate.lockFrom).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const left = gate.missing.flatMap((m) => m.fields);
  const onProfile = pathname === '/profile' || pathname.startsWith('/profile/');
  return (
    <div className="pgw" role="status">
      <i className="fa-solid fa-triangle-exclamation pgw-icon" aria-hidden="true" />
      <div className="pgw-text">
        <b>Complete your placement profile by {when}.</b> After that the LMS stays locked until it is done.
        <span className="pgw-left"> Still needed: {left.slice(0, 6).join(', ')}{left.length > 6 ? ` and ${left.length - 6} more` : ''}.</span>
      </div>
      {!onProfile && <Link to="/profile" className="pgw-btn">Complete profile</Link>}
      <button type="button" className="pgw-close" aria-label="Hide until next login" onClick={() => { setHidden(true); try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ } }}>×</button>
    </div>
  );
};

export default ProfileGateWarning;
