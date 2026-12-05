import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Sprout } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { t as translateUI } from '../utils/i18n';

export default function PasswordResetPage() {
  const { session, updatePassword } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    if (!session) {
      setErrorMessage('Open the password reset link from your email to continue.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('The passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(password);
      toast.success('Password updated successfully.');
      navigate('/', { replace: true });
    } catch (error) {
      setErrorMessage(error.message || 'Could not update your password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo"><Sprout size={28} /></div>
          <h1>{translateUI('Reset password')}</h1>
          <p>{translateUI('Set a new password for your account.')}</p>
        </div>
        {errorMessage && <div className="alert alert-danger">{translateUI(errorMessage)}</div>}
        <form onSubmit={submit} className="auth-form">
          <div className="form-group">
            <label className="form-label">{translateUI('New password')}</label>
            <div className="search-input-wrap">
              <Lock size={16} />
              <input
                type="password"
                className="form-control"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">{translateUI('Confirm new password')}</label>
            <div className="search-input-wrap">
              <Lock size={16} />
              <input
                type="password"
                className="form-control"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
          </div>
          <button type="submit" className="btn btn-primary auth-submit" disabled={submitting}>
            {translateUI(submitting ? 'Saving...' : 'Update Password')}
          </button>
        </form>
      </div>
    </div>
  );
}
