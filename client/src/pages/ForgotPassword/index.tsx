import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { DoorPage } from '../../components/studentUi/DoorPage';
import { Field, Icon, Note } from '../../components/studentUi';

export const ForgotPassword: React.FC = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim()) {
      setError('Enter your email.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError('That does not look like an email address. Check it and try again.');
      return;
    }

    setLoading(true);

    try {
      const API_URL = process.env.REACT_APP_API_URL || '/api/v1';
      
      const response = await fetch(`${API_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.toLowerCase() })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to send reset email');
      }

      setSuccess(true);
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const back = <p className="door-foot"><Link to="/login" className="su-link"><Icon name="arrow-left" /> Back to login</Link></p>;

  if (success) return (
    <DoorPage icon="envelope-circle-check" tone="ok" title="Check your email" sub={<>If {email} has an account, a link to set a new password is on its way. It can take a few minutes. Look in spam too.</>}>
      <button type="button" className="su-btn quiet" onClick={() => { setSuccess(false); setEmail(''); }}>Use another email</button>
      {back}
    </DoorPage>
  );
  return (
    <DoorPage title="Forgot your password?" sub="Enter the email you log in with. We will send you a link to set a new one.">
      <form onSubmit={handleSubmit} noValidate>
        {error && <Note tone="bad">{error}</Note>}
        <Field label="Email"><input type="email" className="su-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" disabled={loading} autoComplete="email" autoFocus /></Field>
        <button type="submit" className="su-btn" disabled={loading}>{loading ? 'Sending…' : 'Send the link'}</button>
      </form>
      {back}
    </DoorPage>
  );
};

export default ForgotPassword;
