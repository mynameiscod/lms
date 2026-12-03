import React, { useState } from 'react';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { e164 } from '../../utils/phone';
import './CopyPhone.css';

/**
 * A small "copy number" button next to a lead's phone — for Super Admins and System Admins only.
 * Copies +91XXXXXXXXXX (or the number as saved when it can't be read) and says "Copied" briefly.
 */
export const canCopyPhone = (role?: string) => role === 'SUPER_ADMIN' || role === 'TENANT_ADMIN';

const CopyPhone: React.FC<{ phone?: string | null; className?: string }> = ({ phone, className }) => {
  const user = useOptionalAuth()?.user;
  const [done, setDone] = useState(false);
  if (!phone || !canCopyPhone(user?.role)) return null;
  const value = e164(phone) || String(phone).trim();
  const copy = async (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const t = document.createElement('textarea'); t.value = value; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
      }
      setDone(true); window.setTimeout(() => setDone(false), 1500);
    } catch { /* clipboard blocked: nothing to do */ }
  };
  return (
    <button type="button" className={`cb-copy-phone${done ? ' done' : ''}${className ? ` ${className}` : ''}`} onClick={copy}
      title={done ? 'Copied' : `Copy ${value}`} aria-label={done ? 'Phone number copied' : 'Copy phone number'}>
      <i className={`bi ${done ? 'bi-check2' : 'bi-copy'}`} aria-hidden="true" />{done && <span className="cb-copy-phone-msg">Copied</span>}
    </button>
  );
};

export default CopyPhone;
