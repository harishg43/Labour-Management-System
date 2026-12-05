import { t as translateUI } from '../utils/i18n';
import { useEffect, useState } from 'react';
import {
  Settings,
  ShieldCheck,
  Database,
  CheckCircle2,
  XCircle,
  KeyRound,
  Save,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { checkDatabaseHealth, updateMyProfile } from '../services/api';

export default function SettingsPage() {
  const { user, profile, refreshProfile, canAdjustSalary, updatePassword } = useAuth();
  const isOwner = ['owner', 'admin'].includes(profile?.role);
  const toast = useToast();

  const [fullName, setFullName] = useState('');
  const [plantationName, setPlantationName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [dbHealth, setDbHealth] = useState(null);
  const [checkingDb, setCheckingDb] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPlantationName(profile.plantation_name || '');
      setPhone(profile.phone || '');
    }
  }, [profile]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user?.id) return;
    setSavingProfile(true);
    try {
      await updateMyProfile(user.id, {
        full_name: fullName.trim(),
        ...(isOwner ? {
          plantation_name: plantationName.trim() || 'Cardamom Plantation Estate',
          phone: phone.trim(),
        } : {}),
      });
      await refreshProfile();
      toast.success('Profile and plantation settings updated.');
    } catch (err) {
      toast.error(err.message || 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters.');
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      toast.success('Password updated successfully.');
    } catch (err) {
      toast.error(err.message || 'Could not update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const runHealthCheck = async () => {
    setCheckingDb(true);
    try {
      const res = await checkDatabaseHealth();
      setDbHealth(res);
      const allOk = Object.values(res).every((r) => r.ok);
      if (allOk) toast.success('All 6 Supabase tables verified!');
      else toast.error('Some tables reported an error. Run the SQL migration.');
    } catch (err) {
      toast.error(err.message || 'Health check failed.');
    } finally {
      setCheckingDb(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI("Settings & Permissions")}</h2>
          <p>{translateUI("Manage plantation estate details, user permissions, security, and database health")}</p>
        </div>
      </div>

      <div className="two-col-grid">
        {/* Profile & Plantation Settings */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Settings size={18} color="var(--green-700)" />{translateUI("Plantation & Admin Profile")}</h3>
          </div>
          <div className="card-body">
            <form
              onSubmit={handleSaveProfile}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div className="form-group">
                <label className="form-label">{translateUI("Signed-in Email")}</label>
                <input
                  type="text"
                  className="form-control"
                  value={user?.email || ''}
                  disabled
                />
              </div>

              <div className="form-group">
                <label className="form-label">{translateUI("Full Name")}</label>
                <input
                  type="text"
                  className="form-control"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              {isOwner && <div className="form-group">
                <label className="form-label">{translateUI("Plantation / Estate Name")}</label>
                <input
                  type="text"
                  className="form-control"
                  value={plantationName}
                  onChange={(e) => setPlantationName(e.target.value)}
                  required
                />
              </div>}

              {isOwner && <div className="form-group">
                <label className="form-label">{translateUI("Contact Phone")}</label>
                <input
                  type="tel"
                  className="form-control"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={translateUI("Optional estate contact number")}
                />
              </div>}

              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingProfile}
                style={{ alignSelf: 'flex-start' }}
              >
                <Save size={15} />
                {savingProfile ? translateUI("Saving...") : translateUI("Save Settings")}
              </button>
            </form>
          </div>
        </div>

        {/* Permissions, Password & Database Verification */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <ShieldCheck size={18} color="var(--green-700)" />{translateUI("Role & Salary Adjustment Permissions")}</h3>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <strong>{translateUI("Role:")}</strong>{' '}
                <span className="badge badge-green" style={{ textTransform: 'capitalize' }}>
                  {profile?.role || 'admin'}
                </span>
              </div>
              <div>
                <strong>{translateUI("Daily Attendance Salary Adjustment:")}</strong>{' '}
                {canAdjustSalary ? (
                  <span className="badge badge-green">{translateUI("Allowed")}</span>
                ) : (
                  <span className="badge badge-amber">{translateUI("Locked (Standard Rate Only)")}</span>
                )}
              </div>
              <p className="form-hint" style={{ margin: 0 }}>{translateUI("Salary adjustments on attendance entries are enforced both in the UI and by a PostgreSQL trigger on the")}<code>{translateUI("attendance")}</code>{translateUI("table.")}</p>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <KeyRound size={18} color="var(--green-700)" />{translateUI("Update Password")}</h3>
            </div>
            <div className="card-body">
              <form
                onSubmit={handleChangePassword}
                style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
              >
                <input
                  type="password"
                  className="form-control"
                  style={{ flex: 1, minWidth: 200 }}
                  placeholder={translateUI("New password (min 8 characters)")}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-secondary"
                  disabled={savingPassword}
                >
                  {savingPassword ? translateUI("Updating...") : translateUI("Change Password")}
                </button>
              </form>
            </div>
          </div>

          {isOwner && <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Database size={18} color="var(--green-700)" />{translateUI("Supabase Tables Verification")}</h3>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={runHealthCheck}
                disabled={checkingDb}
              >
                {checkingDb ? translateUI("Checking...") : translateUI("Verify Tables")}
              </button>
            </div>
            <div className="card-body">
              {!dbHealth ? (
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13 }}>{translateUI("Click “Verify Tables” to test connectivity to all 6 required Supabase PostgreSQL tables.")}</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                  {Object.entries(dbHealth).map(([table, status]) => (
                    <div
                      key={table}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 13,
                      }}
                    >
                      {status.ok ? (
                        <CheckCircle2 size={16} color="var(--green-700)" />
                      ) : (
                        <XCircle size={16} color="#dc2626" />
                      )}
                      <code>{table}</code>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}
