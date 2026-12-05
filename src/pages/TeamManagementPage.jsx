import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus, RefreshCw, ShieldCheck, UserCog } from 'lucide-react';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  fetchOwnerActivity,
  fetchOwnerMembers,
  manageEstateMember,
} from '../services/api';
import { t as translateUI } from '../utils/i18n';

const MODULES = [
  { key: 'dashboard', label: 'Dashboard', actions: ['view'] },
  { key: 'labourers', label: 'Labour Management', actions: ['view', 'add', 'edit', 'delete'] },
  { key: 'lands', label: 'Land Management', actions: ['view', 'add', 'edit', 'delete'] },
  { key: 'attendance', label: 'Daily Attendance', actions: ['view', 'add', 'edit', 'delete', 'adjust_salary'] },
  { key: 'work_management', label: 'Work Management', actions: ['view', 'add', 'edit', 'delete'] },
  { key: 'payments', label: 'Payment Management', actions: ['view', 'add', 'edit', 'delete'] },
  { key: 'advances', label: 'Advance Management', actions: ['view', 'add', 'edit', 'delete'] },
  { key: 'reports', label: 'Reports', actions: ['view'] },
];
const ACTION_LABELS = {
  view: 'View',
  add: 'Add',
  edit: 'Edit',
  delete: 'Delete',
  adjust_salary: 'Adjust salary',
};

function emptyPermissions() {
  return { dashboard: { view: true } };
}

export default function TeamManagementPage() {
  const { profile } = useAuth();
  const toast = useToast();
  const [members, setMembers] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [resetMember, setResetMember] = useState(null);
  const [role, setRole] = useState('manager');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [permissions, setPermissions] = useState(emptyPermissions);

  const loadData = useCallback(async () => {
    if (!profile?.owner_id) return;
    setLoading(true);
    try {
      const [memberRows, activityRows] = await Promise.all([
        fetchOwnerMembers(profile.owner_id),
        fetchOwnerActivity(),
      ]);
      setMembers(memberRows);
      setActivity(activityRows);
    } catch (error) {
      toast.error(error.message || 'Could not load estate accounts.');
    } finally {
      setLoading(false);
    }
  }, [profile?.owner_id, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingMember(null);
    setRole('manager');
    setFullName('');
    setMobile('');
    setPassword('');
    setIsActive(true);
    setPermissions(emptyPermissions());
    setFormOpen(true);
  };

  const openEdit = (member) => {
    setEditingMember(member);
    setRole(member.role);
    setFullName(member.full_name || '');
    setMobile(member.mobile_number || '');
    setPassword('');
    setIsActive(member.is_active);
    setPermissions(member.permissions || {});
    setFormOpen(true);
  };

  const updatePermission = (moduleKey, action, enabled) => {
    setPermissions((current) => {
      const nextModulePermissions = { ...(current[moduleKey] || {}), [action]: enabled };
      if (action === 'view' && !enabled) {
        Object.keys(nextModulePermissions).forEach((permission) => {
          nextModulePermissions[permission] = false;
        });
      } else if (action !== 'view' && enabled) {
        nextModulePermissions.view = true;
      }
      return { ...current, [moduleKey]: nextModulePermissions };
    });
  };

  const saveMember = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      if (editingMember) {
        await manageEstateMember({
          action: 'update',
          memberId: editingMember.id,
          fullName,
          mobile,
          isActive,
          permissions,
        });
        toast.success('Account updated successfully.');
      } else {
        if (password.length < 8) {
          toast.error('Use a password with at least 8 characters.');
          setSaving(false);
          return;
        }
        await manageEstateMember({
          action: 'create',
          role,
          fullName,
          mobile,
          password,
          permissions,
        });
        toast.success(`${role === 'manager' ? 'Manager' : 'User'} account created.`);
      }
      setFormOpen(false);
      await loadData();
    } catch (error) {
      toast.error(error.message || 'Could not save this account.');
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    if (!resetMember) return;
    if (password.length < 8) {
      toast.error('Use a password with at least 8 characters.');
      return;
    }
    setSaving(true);
    try {
      await manageEstateMember({
        action: 'reset_password',
        memberId: resetMember.id,
        password,
      });
      toast.success('Password reset. Share the temporary password with the user securely.');
      setResetOpen(false);
      setPassword('');
    } catch (error) {
      toast.error(error.message || 'Could not reset the password.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading estate team..." />;

  return (
    <div className="team-management-page">
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI('Team Management')}</h2>
          <p>{translateUI('Create accounts, set permissions, and review activity for your estate.')}</p>
        </div>
        <div className="page-header-actions">
          <button type="button" className="btn btn-secondary" onClick={loadData}>
            <RefreshCw size={15} />{translateUI('Refresh')}
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />{translateUI('Create Account')}
          </button>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h3 className="card-title"><UserCog size={18} />{translateUI('Estate Accounts')}</h3>
        </div>
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>{translateUI('Name')}</th>
                <th>{translateUI('Role')}</th>
                <th>{translateUI('Mobile Number')}</th>
                <th>{translateUI('Status')}</th>
                <th>{translateUI('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td>{member.full_name}</td>
                  <td className="text-capitalize">{translateUI(member.role)}</td>
                  <td>{member.mobile_number}</td>
                  <td>{translateUI(member.is_active ? 'Active' : 'Inactive')}</td>
                  <td>
                    <div className="table-actions">
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEdit(member)}>
                        {translateUI('Edit')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-soft"
                        onClick={() => {
                          setResetMember(member);
                          setPassword('');
                          setResetOpen(true);
                        }}
                      >
                        <KeyRound size={14} />{translateUI('Reset Password')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {members.length === 0 && (
                <tr><td colSpan="5" className="empty-cell">{translateUI('No managers or users have been created.')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: 20 }}>
        <div className="card-header">
          <h3 className="card-title"><ShieldCheck size={18} />{translateUI('Recent Activity')}</h3>
        </div>
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>{translateUI('Date')}</th>
                <th>{translateUI('User')}</th>
                <th>{translateUI('Role')}</th>
                <th>{translateUI('Action')}</th>
                <th>{translateUI('Module')}</th>
                <th>{translateUI('Record ID')}</th>
              </tr>
            </thead>
            <tbody>
              {activity.map((entry) => (
                <tr key={entry.id}>
                  <td>{new Date(entry.created_at).toLocaleString()}</td>
                  <td>{entry.actor_name}</td>
                  <td>{translateUI(entry.actor_role)}</td>
                  <td>{translateUI(entry.action)}</td>
                  <td>{translateUI(entry.module)}</td>
                  <td><code>{entry.record_id || '—'}</code></td>
                </tr>
              ))}
              {activity.length === 0 && (
                <tr><td colSpan="6" className="empty-cell">{translateUI('No activity recorded yet')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        isOpen={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={translateUI(editingMember ? 'Edit Account' : 'Create Estate Account')}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)} disabled={saving}>
              {translateUI('Cancel')}
            </button>
            <button type="submit" form="member-form" className="btn btn-primary" disabled={saving}>
              {translateUI(saving ? 'Saving...' : 'Save')}
            </button>
          </>
        }
      >
        <form id="member-form" onSubmit={saveMember} className="auth-form">
          {!editingMember && (
            <div className="form-group">
              <label className="form-label">{translateUI('Role')}</label>
              <select className="form-control" value={role} onChange={(event) => setRole(event.target.value)}>
                <option value="manager">{translateUI('Manager')}</option>
                <option value="user">{translateUI('User')}</option>
              </select>
            </div>
          )}
          <div className="form-group">
            <label className="form-label">{translateUI('Full Name')}</label>
            <input className="form-control" value={fullName} onChange={(event) => setFullName(event.target.value)} minLength="2" required />
          </div>
          <div className="form-group">
            <label className="form-label">{translateUI('Mobile Number')}</label>
            <input className="form-control" type="tel" value={mobile} onChange={(event) => setMobile(event.target.value)} required />
          </div>
          {!editingMember && (
            <div className="form-group">
              <label className="form-label">{translateUI('Initial Password')}</label>
              <input className="form-control" type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength="8" required autoComplete="new-password" />
            </div>
          )}
          {editingMember && (
            <label className="checkbox-label">
              <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
              {translateUI('Account active')}
            </label>
          )}
          <div className="form-group">
            <label className="form-label">{translateUI('Permissions')}</label>
            <p className="form-hint">
              {translateUI('Reports view permits reading estate records for reports. Payment view includes the labour, attendance, and advance records used by the salary ledger.')}
            </p>
            <div className="table-responsive">
              <table className="data-table permission-table">
                <thead>
                  <tr><th>{translateUI('Module')}</th><th>{translateUI('Permissions')}</th></tr>
                </thead>
                <tbody>
                  {MODULES.map((module) => (
                    <tr key={module.key}>
                      <td>{translateUI(module.label)}</td>
                      <td>
                        <div className="permission-options">
                          {module.actions.map((action) => (
                            <label key={action} className="checkbox-label">
                              <input
                                type="checkbox"
                                checked={permissions[module.key]?.[action] === true}
                                onChange={(event) => updatePermission(module.key, action, event.target.checked)}
                              />
                              {translateUI(ACTION_LABELS[action])}
                            </label>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={resetOpen}
        onClose={() => !saving && setResetOpen(false)}
        title={translateUI('Reset Password')}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setResetOpen(false)} disabled={saving}>
              {translateUI('Cancel')}
            </button>
            <button type="submit" form="reset-password-form" className="btn btn-primary" disabled={saving}>
              {translateUI('Reset Password')}
            </button>
          </>
        }
      >
        <p>{translateUI('Set a temporary password for')} {resetMember?.full_name}.</p>
        <form id="reset-password-form" onSubmit={savePassword}>
          <input
            type="password"
            className="form-control"
            placeholder={translateUI('Temporary password (min 8 characters)')}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength="8"
            autoComplete="new-password"
            required
          />
        </form>
      </Modal>
    </div>
  );
}
