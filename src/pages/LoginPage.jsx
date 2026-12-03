import { useState } from 'react';
import { Sprout, Lock, Mail, User, Building2, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

export default function LoginPage() {
  const { signIn, signUp, resendConfirmation } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [plantationName, setPlantationName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const isUnconfirmedError = errorMsg.toLowerCase().includes('email not confirmed');

  const handleResend = async () => {
    if (!email.trim()) return;
    setResending(true);
    try {
      await resendConfirmation(email);
      setErrorMsg('');
      setInfoMsg(
        `Confirmation email re-sent to ${email.trim()}. Check your inbox/spam or confirm the user in Supabase Dashboard → Authentication → Users.`
      );
      toast.success('Confirmation email sent.');
    } catch (err) {
      toast.error(err.message || 'Could not resend confirmation email.');
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
        toast.success('Welcome back to Cardamom Estate Management.');
      } else {
        const res = await signUp({ email, password, fullName, plantationName });
        if (res?.session) {
          toast.success('Account created and signed in!');
        } else {
          setInfoMsg(
            'Account created! Please check your email inbox to confirm your address before signing in.'
          );
          setMode('login');
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo">
            <Sprout size={28} />
          </div>
          <h1>Cardamom Labour Management</h1>
          <p>
            {mode === 'login'
              ? 'Sign in to manage plantation workforce, attendance & payroll'
              : 'Create your estate administrator account'}
          </p>
        </div>

        {errorMsg && (
          <div className="alert alert-danger" style={{ flexDirection: 'column', gap: 8 }}>
            <div>{errorMsg}</div>
            {isUnconfirmedError && (
              <div style={{ fontSize: 12.5 }}>
                Check your inbox/spam folder for the verification link, or confirm the user
                in <strong>Supabase Dashboard → Authentication → Users</strong>.{' '}
                <button
                  type="button"
                  className="link-primary"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    color: 'inherit',
                    textDecoration: 'underline',
                  }}
                  onClick={handleResend}
                  disabled={resending}
                >
                  {resending ? 'Sending...' : 'Resend confirmation email'}
                </button>
              </div>
            )}
          </div>
        )}
        {infoMsg && <div className="alert alert-info">{infoMsg}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {mode === 'signup' && (
            <>
              <div className="form-group">
                <label className="form-label">
                  Full Name <span className="required">*</span>
                </label>
                <div className="search-input-wrap">
                  <User size={16} />
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Rajesh Nair"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Plantation / Estate Name</label>
                <div className="search-input-wrap">
                  <Building2 size={16} />
                  <input
                    type="text"
                    className="form-control"
                    placeholder="e.g. Idukki Green Cardamom Estate"
                    value={plantationName}
                    onChange={(e) => setPlantationName(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className="form-group">
            <label className="form-label">
              Email Address <span className="required">*</span>
            </label>
            <div className="search-input-wrap">
              <Mail size={16} />
              <input
                type="email"
                className="form-control"
                placeholder="admin@plantation.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">
              Password <span className="required">*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <div className="search-input-wrap">
                <Lock size={16} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  style={{ paddingRight: 38 }}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: 4,
                }}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px', marginTop: 4 }}
            disabled={submitting}
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
          </button>
        </form>

        <div className="auth-switch">
          {mode === 'login' ? (
            <>
              Need an administrator account?{' '}
              <button
                type="button"
                className="link-primary"
                style={{ border: 'none', background: 'transparent', padding: 0 }}
                onClick={() => {
                  setMode('signup');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
              >
                Sign Up
              </button>
            </>
          ) : (
            <>
              Already registered?{' '}
              <button
                type="button"
                className="link-primary"
                style={{ border: 'none', background: 'transparent', padding: 0 }}
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
              >
                Sign In
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
