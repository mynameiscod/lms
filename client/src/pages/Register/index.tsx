import React, { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { DoorPage, PasswordField } from '../../components/studentUi/DoorPage';
import { Field, Note } from '../../components/studentUi';

const RegisterPage: React.FC = () => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [isJoiningOrg, setIsJoiningOrg] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Check if user is joining an existing org via invite link
  useEffect(() => {
    const urlTenantId = searchParams.get('tenantId');
    if (urlTenantId) {
      setTenantId(urlTenantId);
      setIsJoiningOrg(true);
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Use at least 8 characters for your password.');
      return;
    }

    if (password !== confirmPassword) {
      setError('The two passwords are not the same.');
      return;
    }

    setLoading(true);

    try {
      if (!firstName || !lastName || !email || !password || !tenantId) {
        throw new Error('Please fill in all fields');
      }

      await register(firstName, lastName, email, password, tenantId);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const login = <p className="door-foot">Already have an account? <Link to="/login" className="su-link">Log in</Link></p>;

  // No invite: say so instead of showing a form that cannot work.
  if (!isJoiningOrg) return (
    <DoorPage icon="envelope-open-text" title="You need an invite link" sub="Your institute sends you a link to create your account. Open that link on this device. If you do not have it, ask your institute.">
      <Link to="/login" className="su-btn">Log in</Link>
      <p className="door-foot">Setting up an institute? <Link to="/create-organization" className="su-link">Create an organization</Link></p>
    </DoorPage>
  );

  return (
    <DoorPage wide title="Create your account" sub="You were invited to join your institute. This takes a minute.">
      <form onSubmit={handleSubmit}>
        {error && <Note tone="bad">{error}</Note>}
        <div className="su-form">
          <Field label="First name"><input className="su-input" name="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" required /></Field>
          <Field label="Last name"><input className="su-input" name="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" required /></Field>
          <Field wide label="Email"><input className="su-input" type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required /></Field>
          <PasswordField label="Password" hint="At least 8 characters." id="password" name="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
          <PasswordField label="Password again" id="confirmPassword" name="confirmPassword" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
        </div>
        <button type="submit" className="su-btn" disabled={loading}>{loading ? 'Creating your account…' : 'Create account'}</button>
      </form>
      {login}
    </DoorPage>
  );
};

export default RegisterPage;
