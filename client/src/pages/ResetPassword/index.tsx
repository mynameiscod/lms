import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DoorPage, PasswordField } from '../../components/studentUi/DoorPage';
import { Icon, Note } from '../../components/studentUi';

export const ResetPassword: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  
  const [formData, setFormData] = useState({
    password: '',
    confirmPassword: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const token = searchParams.get('token');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.password.trim()) {
      setError('Enter a new password.');
      return;
    }

    if (formData.password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError('The two passwords are not the same.');
      return;
    }

    if (!token) {
      setError('Invalid reset link. Please request a new password reset.');
      return;
    }

    setLoading(true);

    try {
      const API_URL = process.env.REACT_APP_API_URL || '/api/v1';
      
      const response = await fetch(`${API_URL}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          password: formData.password
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to reset password');
      }

      setSuccess(true);
      
      // Redirect to login after 3 seconds
      setTimeout(() => {
        navigate('/login');
      }, 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to reset password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const back = <p className="door-foot"><Link to="/login" className="su-link"><Icon name="arrow-left" /> Back to login</Link></p>;

  if (!token) return (
    <DoorPage icon="link-slash" tone="warn" title="This link does not work" sub="It may be incomplete or too old. Ask for a new one and use the latest email.">
      <Link to="/forgot-password" className="su-btn">Send a new link</Link>
      {back}
    </DoorPage>
  );
  if (success) return (
    <DoorPage icon="circle-check" tone="ok" title="Password changed" sub="Log in with your new password. We will take you there in a moment.">
      <Link to="/login" className="su-btn">Log in</Link>
    </DoorPage>
  );
  return (
    <DoorPage title="Set a new password">
      <form onSubmit={handleSubmit} noValidate>
        {error && <Note tone="bad">{error}</Note>}
        <PasswordField label="New password" hint="At least 8 characters." id="password" name="password" value={formData.password} onChange={handleChange} disabled={loading} autoComplete="new-password" autoFocus />
        <PasswordField label="New password again" id="confirmPassword" name="confirmPassword" value={formData.confirmPassword} onChange={handleChange} disabled={loading} autoComplete="new-password" />
        <button type="submit" className="su-btn" disabled={loading}>{loading ? 'Saving…' : 'Save password'}</button>
      </form>
      {back}
    </DoorPage>
  );
};

export default ResetPassword;
