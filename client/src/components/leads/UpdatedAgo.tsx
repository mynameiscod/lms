import React, { useEffect, useState } from 'react';
import './UpdatedAgo.css';

const agoText = (at: Date, now: number) => {
  const mins = Math.floor((now - at.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return hrs < 24 ? `${hrs} hr ago` : at.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

/** "Updated 2 min ago · Refresh". The clock ticks on the page only; it never calls the server. */
const UpdatedAgo: React.FC<{ at: Date | null; onRefresh: () => void; busy?: boolean; className?: string }> = ({ at, onRefresh, busy, className }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = window.setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 30000);
    return () => window.clearInterval(t);
  }, [at]);
  return (
    <span className={`cb-updated-ago${className ? ` ${className}` : ''}`}>
      {at && <span className="cb-updated-ago-text" title={at.toLocaleString('en-IN')}>Updated {agoText(at, now)}</span>}
      <button type="button" onClick={onRefresh} disabled={busy} aria-label="Refresh" title="Load the latest">
        <i className={`bi bi-arrow-clockwise${busy ? ' cb-spin' : ''}`} aria-hidden="true" /> Refresh
      </button>
    </span>
  );
};

export default UpdatedAgo;
