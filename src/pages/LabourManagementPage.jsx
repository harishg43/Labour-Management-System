import { t as translateUI, translateExact } from '../utils/i18n';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  UserPlus,
  Search,
  Edit2,
  Eye,
  Power,
  Users,
  Phone,
  Trash2,
} from 'lucide-react';
import {
  fetchLabourers,
  createLabourer,
  updateLabourer,
  deleteLabourer,
} from '../services/api';
import { useToast } from '../contexts/ToastContext';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import { LabourStatusBadge } from '../components/StatusBadge';
import { formatCurrency } from '../utils/formatters';
import { useAuth } from '../contexts/AuthContext';
import { canAccess } from '../utils/permissions';

const EMPTY_FORM = {
  name: '',
  mobile: '',
  labour_type: 'Local',
  daily_salary: '',
};

const LABOUR_TYPES = ['Local', 'Hindi', 'Own Person'];

export default function LabourManagementPage() {
  const { profile } = useAuth();
  const canAdd = canAccess(profile, 'labourers', 'add');
  const canEdit = canAccess(profile, 'labourers', 'edit');
  const canDelete = canAccess(profile, 'labourers', 'delete');
  const toast = useToast();
  const [labourers, setLabourers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLabourer, setEditingLabourer] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [confirmState, setConfirmState] = useState({
    open: false,
    action: null,
    labourer: null,
  });
  const [confirmLoading, setConfirmLoading] = useState(false);

  const loadLabourers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchLabourers();
      setLabourers(data);
    } catch (err) {
      toast.error(err.message || 'Failed to load labourers.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadLabourers();
  }, [loadLabourers]);

  const filteredLabourers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return labourers.filter((l) => {
      const matchesStatus = statusFilter === 'All' || l.status === statusFilter;
      const matchesType = typeFilter === 'All' || l.labour_type === typeFilter;
      const matchesQuery = !q || l.name.toLowerCase().includes(q);
      return matchesStatus && matchesType && matchesQuery;
    });
  }, [labourers, search, statusFilter, typeFilter]);

  const openAddModal = () => {
    setEditingLabourer(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (labourer) => {
    setEditingLabourer(labourer);
    setForm({
      name: labourer.name || '',
      mobile: labourer.mobile || '',
      labour_type: labourer.labour_type || 'Local',
      daily_salary: String(labourer.daily_salary ?? ''),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Labour name is required.');
      return;
    }
    if (!LABOUR_TYPES.includes(form.labour_type)) {
      toast.error('Please select a valid labour type.');
      return;
    }
    const salaryNum = Number(form.daily_salary);
    if (form.daily_salary === '' || !Number.isFinite(salaryNum) || salaryNum < 0) {
      toast.error('Please enter a valid daily salary amount.');
      return;
    }

    setSaving(true);
    try {
      if (editingLabourer) {
        const updated = await updateLabourer(editingLabourer.id, form);
        setLabourers((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        toast.success(`${translateUI('Updated')} ${updated.name}.`);
      } else {
        const created = await createLabourer(form);
        setLabourers((prev) => [...prev, created]);
        toast.success(`${translateUI('Registered')} ${created.name}.`);
      }
      setModalOpen(false);
    } catch (err) {
      toast.error(err.message || 'Could not save labourer details.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmAction = async () => {
    const { action, labourer } = confirmState;
    if (!labourer) return;

    setConfirmLoading(true);
    try {
      if (action === 'delete') {
        await deleteLabourer(labourer.id);
        setLabourers((prev) => prev.filter((item) => item.id !== labourer.id));
        toast.success(`${labourer.name} ${translateUI('and linked records deleted.')}`);
      } else if (action === 'toggle') {
        const nextStatus = labourer.status === 'Active' ? 'Inactive' : 'Active';
        const updated = await updateLabourer(labourer.id, {
          ...labourer,
          status: nextStatus,
        });
        setLabourers((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        toast.success(`${updated.name} ${translateUI('marked as')} ${translateExact(nextStatus)}.`);
      }
      setConfirmState({ open: false, action: null, labourer: null });
    } catch (err) {
      toast.error(err.message || 'Operation failed.');
    } finally {
      setConfirmLoading(false);
    }
  };

  const activeCount = labourers.filter((l) => l.status === 'Active').length;
  const labourTypeCounts = LABOUR_TYPES.reduce((counts, type) => {
    counts[type] = labourers.filter((labourer) => labourer.labour_type === type).length;
    return counts;
  }, {});

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI("Labour Registration & Directory")}</h2>
          <p>
            {labourers.length}{translateUI(" registered labourers (")}{activeCount}{translateUI(" Active,")}{' '}
            {labourers.length - activeCount}{translateUI(" Inactive) |")}{' '}
            {LABOUR_TYPES.map((type, index) => (
              <span key={type}>
                {index > 0 ? translateUI(" | ") : translateUI("")}
                {translateExact(type)}{translateUI(": ")}{labourTypeCounts[type]}
              </span>
            ))}
          </p>
        </div>
        <div className="page-actions">
          {canAdd && <button type="button" className="btn btn-primary" onClick={openAddModal}>
            <UserPlus size={16} />{translateUI("Add New Labourer")}</button>}
        </div>
      </div>

      <div className="card">
        <div className="filter-bar">
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              type="text"
              className="form-control"
              placeholder={translateUI("Search by labour name...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: 150 }}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label={translateUI("Filter by labour type")}
          >
            <option value="All">{translateUI("All Labour Types")}</option>
            {LABOUR_TYPES.map((type) => (
              <option key={type} value={type}>{translateExact(type)}</option>
            ))}
          </select>
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: 150 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={translateUI("Filter by status")}
          >
            <option value="All">{translateUI("All Statuses")}</option>
            <option value="Active">{translateUI("Active Only")}</option>
            <option value="Inactive">{translateUI("Inactive Only")}</option>
          </select>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading labourers..." />
        ) : filteredLabourers.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Users size={22} />
            </div>
            <h3>{translateUI("No labourers found")}</h3>
            <p>
              {labourers.length === 0
                ? translateUI("Click \"Add New Labourer\" to register your plantation workers.")
                : translateUI("Try adjusting your search, labour type, or status filter.")}
            </p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{translateUI("Labour Name")}</th>
                  <th>{translateUI("Mobile Number")}</th>
                  <th>{translateUI("Labour Type")}</th>
                  <th className="text-right">{translateUI("Daily Salary")}</th>
                  <th>{translateUI("Status")}</th>
                  <th className="text-right">{translateUI("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredLabourers.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Link to={`/labourers/${l.id}`} className="link-primary">
                        {l.name}
                      </Link>
                    </td>
                    <td>
                      {l.mobile ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Phone size={13} color="var(--text-muted)" />
                          {l.mobile}
                        </span>
                      ) : '-'}
                    </td>
                    <td>{l.labour_type || '-'}</td>
                    <td className="text-right">
                      <strong>{formatCurrency(l.daily_salary)}</strong>
                    </td>
                    <td>
                      <LabourStatusBadge status={l.status} />
                    </td>
                    <td className="text-right">
                      <div className="row-actions">
                        <Link
                          to={`/labourers/${l.id}`}
                          className="btn btn-ghost btn-icon"
                          title={translateUI("View Individual Labour Report")}
                        >
                          <Eye size={16} />
                        </Link>
                        {canEdit && <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title={translateUI("Edit Labourer")}
                          onClick={() => openEditModal(l)}
                        >
                          <Edit2 size={16} />
                        </button>}
                        {canEdit && <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title={l.status === 'Active' ? translateUI('Deactivate Labourer') : translateUI('Activate Labourer')}
                          onClick={() =>
                            setConfirmState({ open: true, action: 'toggle', labourer: l })
                          }
                        >
                          <Power
                            size={16}
                            color={l.status === 'Active' ? '#d97706' : 'var(--green-700)'}
                          />
                        </button>}
                        {canDelete && <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title={translateUI("Delete Labourer and Linked History")}
                          onClick={() =>
                            setConfirmState({ open: true, action: 'delete', labourer: l })
                          }
                        >
                          <Trash2 size={16} color="#dc2626" />
                        </button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Labourer Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingLabourer
            ? translateUI('Edit Labourer')
            : translateUI('Register New Labourer')
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >{translateUI("Cancel")}</button>
            <button
              type="submit"
              form="labourer-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : editingLabourer ? 'Save Changes' : 'Register Labourer'}
            </button>
          </>
        }
      >
        <form id="labourer-form" onSubmit={handleSave} className="form-grid">
          <div className="form-group">
            <label className="form-label">{translateUI("Labour Name")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              type="text"
              className="form-control"
              placeholder={translateUI("e.g. Ramesh Kumar")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Mobile Number")}</label>
            <input
              type="tel"
              className="form-control"
              placeholder={translateUI("e.g. 9876543210")}
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Labour Type")}<span className="required">{translateUI("*")}</span>
            </label>
            <select
              className="form-control"
              value={form.labour_type}
              onChange={(e) => setForm({ ...form, labour_type: e.target.value })}
              required
            >
              {LABOUR_TYPES.map((type) => (
                <option key={type} value={type}>{translateExact(type)}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Daily Salary (₹)")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              className="form-control"
              placeholder={translateUI("e.g. 700")}
              value={form.daily_salary}
              onChange={(e) => setForm({ ...form, daily_salary: e.target.value })}
              required
            />
            {editingLabourer && (
              <span className="form-hint">{translateUI("Changing daily salary only applies to future attendance; past records remain unchanged.")}</span>
            )}
          </div>

        </form>
      </Modal>

      {/* Confirm Delete / Status Toggle */}
      <ConfirmDialog
        isOpen={confirmState.open}
        onClose={() => setConfirmState({ open: false, action: null, labourer: null })}
        onConfirm={handleConfirmAction}
        loading={confirmLoading}
        variant={confirmState.action === 'delete' ? 'danger' : 'primary'}
        title={
          confirmState.action === 'delete'
            ? translateUI("Delete Labourer")
            : confirmState.labourer?.status === 'Active'
              ? translateUI('Deactivate Labourer')
              : translateUI('Activate Labourer')
        }
        confirmLabel={
          confirmState.action === 'delete'
            ? 'Delete Permanently'
            : confirmState.labourer?.status === 'Active'
              ? 'Deactivate'
              : 'Activate'
        }
        message={
          confirmState.action === 'delete'
            ? `Permanently delete ${confirmState.labourer?.name}? This will also delete their linked attendance, salary payment, and advance records. This action cannot be undone.`
            : `Are you sure you want to mark ${confirmState.labourer?.name} as ${
                confirmState.labourer?.status === 'Active' ? 'Inactive' : 'Active'
              }?`
        }
      />
    </div>
  );
}
