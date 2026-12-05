import { useState } from 'react';
import { Building2, Eye, EyeOff, Lock, Mail, Phone, Sprout, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { t as translateUI, translateExact } from '../utils/i18n';

const roles = ['owner', 'manager', 'user'];

export default function LoginPage() {
  const { signIn, signInWithMobile, registerOwner, requestPasswordReset } = useAuth();
  const toast = useToast();
  const [role, setRole] = useState('owner');
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [estateName, setEstateName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const changeMode = (nextMode) => {
    setMode(nextMode);
    setErrorMsg('');
    setInfoMsg('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (mode === 'register') {
      if (!fullName.trim() || !estateName.trim() || !email.trim()) {
        setErrorMsg('Please complete your name, estate name, and email address.');
        return;
      }
    } else if (role === 'owner' && !email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    } else if (role !== 'owner' && !mobile.trim()) {
      setErrorMsg('Please enter your mobile number.');
      return;
    } else if (mode === 'login' && !password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        await registerOwner({ fullName, estateName, email });
        changeMode('login');
        setInfoMsg('Registration request received. Check your email for an invitation to set your password.');
        toast.success('Owner invitation sent.');
      } else if (mode === 'forgot') {
        if (role !== 'owner') {
          setInfoMsg('Contact your estate owner to reset your password.');
        } else {
          await requestPasswordReset(email);
          setInfoMsg('If an account exists for this address, a password reset email has been sent.');
        }
      } else if (role === 'owner') {
        await signIn(email, password);
        toast.success('Welcome back to Cardamom Estate Management.');
      } else {
        await signInWithMobile(mobile, password, role);
        toast.success('Welcome back to Cardamom Estate Management.');
      }
    } catch (error) {
      setErrorMsg(error.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const heading = mode === 'register'
    ? 'Register your estate'
    : mode === 'forgot'
      ? 'Forgot password?'
      : `${role[0].toUpperCase()}${role.slice(1)} Login`;

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo"><Sprout size={28} /></div>
          <h1>{translateUI('Cardamom Labour Management')}</h1>
          <p>{mode === 'register'
            ? translateUI('Create an owner account for your estate')
            : translateUI('Sign in to manage plantation workforce, attendance & payroll')}</p>
        </div>

        {mode === 'login' && (
          <div className="auth-role-switch" role="tablist" aria-label={translateUI('Choose login type')}>
            {roles.map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={role === item}
                className={role === item ? 'active' : ''}
                onClick={() => {
                  setRole(item);
                  setErrorMsg('');
                  setInfoMsg('');
                }}
              >
                {translateUI(`${item[0].toUpperCase()}${item.slice(1)} Login`)}
              </button>
            ))}
          </div>
        )}

        <h2 className="auth-mode-title">{translateUI(heading)}</h2>
        {errorMsg && <div className="alert alert-danger">{translateExact(errorMsg)}</div>}
        {infoMsg && <div className="alert alert-info">{translateExact(infoMsg)}</div>}

        {mode === 'forgot' && role !== 'owner' ? (
          <div className="alert alert-info">{translateUI('Contact your estate owner to reset your password.')}</div>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            {mode === 'register' && (
              <>
                <div className="form-group">
                  <label className="form-label">{translateUI('Full Name')}<span className="required">*</span></label>
                  <div className="search-input-wrap">
                    <User size={16} />
                    <input className="form-control" value={fullName} onChange={(event) => setFullName(event.target.value)} required autoComplete="name" />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">{translateUI('Estate Name')}<span className="required">*</span></label>
                  <div className="search-input-wrap">
                    <Building2 size={16} />
                    <input className="form-control" value={estateName} onChange={(event) => setEstateName(event.target.value)} required />
                  </div>
                </div>
              </>
            )}

            {(role === 'owner' || mode === 'register' || mode === 'forgot') ? (
              <div className="form-group">
                <label className="form-label">{translateUI('Email Address')}<span className="required">*</span></label>
                <div className="search-input-wrap">
                  <Mail size={16} />
                  <input
                    type="email"
                    className="form-control"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    autoComplete="email"
                  />
                </div>
              </div>
            ) : (
              <div className="form-group">
                <label className="form-label">{translateUI('Mobile Number')}<span className="required">*</span></label>
                <div className="search-input-wrap">
                  <Phone size={16} />
                  <input
                    type="tel"
                    className="form-control"
                    value={mobile}
                    onChange={(event) => setMobile(event.target.value)}
                    required
                    autoComplete="tel"
                  />
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="form-group">
                <label className="form-label">{translateUI('Password')}<span className="required">*</span></label>
                <div className="auth-password-wrap">
                  <div className="search-input-wrap">
                    <Lock size={16} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="form-control"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      autoComplete="current-password"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={translateUI(showPassword ? 'Hide password' : 'Show password')}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary auth-submit" disabled={submitting}>
              {submitting
                ? translateUI('Please wait...')
                : mode === 'register'
                  ? translateUI('Request Owner Invitation')
                  : mode === 'forgot'
                    ? translateUI('Send Reset Link')
                    : translateUI('Sign In')}
            </button>
          </form>
        )}

        {mode === 'login' && role === 'owner' && (
          <button type="button" className="link-primary auth-secondary-action" onClick={() => changeMode('forgot')}>
            {translateUI('Forgot password?')}
          </button>
        )}
        {mode === 'login' && (
          <div className="auth-switch">
            {translateUI('New estate owner?')}{' '}
            <button type="button" className="link-primary" onClick={() => changeMode('register')}>
              {translateUI('Register your estate')}
            </button>
          </div>
        )}
        {mode !== 'login' && (
          <div className="auth-switch">
            <button type="button" className="link-primary" onClick={() => changeMode('login')}>
              {translateUI('Return to login')}
            </button>
          </div>
        )}
        {mode === 'login' && role !== 'owner' && (
          <button type="button" className="link-primary auth-secondary-action" onClick={() => changeMode('forgot')}>
            {translateUI('Forgot password?')}
          </button>
        )}
      </div>
    </div>
  );
}
