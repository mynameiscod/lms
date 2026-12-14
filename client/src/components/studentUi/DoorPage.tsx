import React, { useState } from 'react';
import { Icon, Tone } from './index';
import './doorPage.css';

/**
 * The pages a student meets outside the app: forgot and reset password, joining by invite, and the
 * attendance check-in. One card under the logo.
 */
export const DoorPage: React.FC<{ icon?: string; tone?: Tone; busy?: boolean; title: string; sub?: React.ReactNode; children?: React.ReactNode; wide?: boolean }> = ({ icon, tone = '', busy, title, sub, children, wide }) => (
  <main className="su door">
    <img src="/assets/logo.png" alt="CodeBegun" />
    <section className={`door-card ${wide ? 'wide' : ''}`} aria-live="polite">
      {busy ? <span className="door-spin" aria-hidden /> : icon && <span className={`door-ic ${tone}`}><Icon name={icon} /></span>}
      <h1>{title}</h1>
      {sub && <p className="door-sub">{sub}</p>}
      {children}
    </section>
  </main>
);

/** A password box with a show/hide button. */
export const PasswordField: React.FC<{ label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>> = ({ label, hint, id, ...input }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="su-field">
      <label htmlFor={id}>{label}</label>
      <div className="door-pw"><input {...input} id={id} type={show ? 'text' : 'password'} className="su-input" />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name={show ? 'eye-slash' : 'eye'} /></button></div>
      {hint && <small>{hint}</small>}
    </div>
  );
};
