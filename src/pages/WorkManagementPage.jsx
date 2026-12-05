import { t as translateUI } from '../utils/i18n';
import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Briefcase,
  Plus,
  Edit2,
  Trash2,
  Power,
  BarChart3,
} from 'lucide-react';
import {
  fetchWorkCategories,
  createWorkCategory,
  updateWorkCategory,
  deleteWorkCategory,
  fetchAllAttendance,
} from '../services/api';
import { useToast } from '../contexts/ToastContext';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatCurrency } from '../utils/formatters';
import { formatDisplayDate, getSundayToSaturdayWeek, toISODate } from '../utils/dateUtils';
import { roundCurrency } from '../utils/calculations';
import { useAuth } from '../contexts/AuthContext';
import { canAccess } from '../utils/permissions';

export default function WorkManagementPage() {
  const { profile } = useAuth();
  const canAdd = canAccess(profile, 'work_management', 'add');
  const canEdit = canAccess(profile, 'work_management', 'edit');
  const canDelete = canAccess(profile, 'work_management', 'delete');
  const canViewAttendance = canAccess(profile, 'attendance') || canAccess(profile, 'reports');
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(true);

  const currentWeek = useMemo(() => getSundayToSaturdayWeek(toISODate()), []);
  const [rangeStart, setRangeStart] = useState(currentWeek.startDate);
  const [rangeEnd, setRangeEnd] = useState(currentWeek.endDate);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [form, setForm] = useState({ name: '', description: '', is_active: true });
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState({ open: false, cat: null });
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, att] = await Promise.all([
        fetchWorkCategories(),
        canViewAttendance ? fetchAllAttendance() : Promise.resolve([]),
      ]);
      setCategories(cats);
      setAttendance(att);
    } catch (err) {
      toast.error(err.message || 'Failed to load work categories.');
    } finally {
      setLoading(false);
    }
  }, [canViewAttendance, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const workSummary = useMemo(() => {
    const filtered = attendance.filter(
      (a) =>
        a.attendance_date >= rangeStart &&
        a.attendance_date <= rangeEnd &&
        a.status !== 'Absent'
    );

    const map = {};
    for (const row of filtered) {
      const key = row.work_performed || 'Other Work';
      if (!map[key]) {
        map[key] = { name: key, entries: 0, manDays: 0, expense: 0 };
      }
      map[key].entries += 1;
      map[key].manDays += row.status === 'Present' ? 1 : 0.5;
      map[key].expense = roundCurrency(
        map[key].expense + Number(row.earned_salary || 0)
      );
    }

    return Object.values(map).sort((a, b) => b.expense - a.expense);
  }, [attendance, rangeStart, rangeEnd]);

  const openAdd = () => {
    setEditingCat(null);
    setForm({ name: '', description: '', is_active: true });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditingCat(cat);
    setForm({
      name: cat.name,
      description: cat.description || '',
      is_active: cat.is_active !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Work category name is required.');
      return;
    }
    setSaving(true);
    try {
      if (editingCat) {
        const updated = await updateWorkCategory(editingCat.id, form);
        setCategories((prev) =>
          prev.map((c) => (c.id === updated.id ? updated : c))
        );
        toast.success(`${translateUI('Updated work category')} "${updated.name}".`);
      } else {
        const created = await createWorkCategory(form);
        setCategories((prev) => [...prev, created]);
        toast.success(`${translateUI('Added work category')} "${created.name}".`);
      }
      setModalOpen(false);
    } catch (err) {
      toast.error(err.message || 'Could not save work category.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat) => {
    try {
      const updated = await updateWorkCategory(cat.id, {
        ...cat,
        is_active: !cat.is_active,
      });
      setCategories((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      toast.success(
        `"${updated.name}" is now ${updated.is_active ? 'Active' : 'Inactive'}.`
      );
    } catch (err) {
      toast.error(err.message || 'Failed to update status.');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete.cat) return;
    setDeleting(true);
    try {
      await deleteWorkCategory(confirmDelete.cat.id);
      setCategories((prev) => prev.filter((c) => c.id !== confirmDelete.cat.id));
      toast.success(`${translateUI('Deleted')} "${confirmDelete.cat.name}".`);
      setConfirmDelete({ open: false, cat: null });
    } catch (err) {
      toast.error(err.message || 'Could not delete category.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI("Work Categories & Estate Task Summary")}</h2>
          <p>{translateUI("Manage plantation work categories and monitor labour allocation by task")}</p>
        </div>
        <div className="page-actions">
          {canAdd && <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Plus size={16} />{translateUI("Add Work Category")}</button>
          }
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading work management..." />
      ) : (
        <div className="two-col-grid">
          {/* Categories Management */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <Briefcase size={18} color="var(--green-700)" />{translateUI("Plantation Work Categories (")}{categories.length}{translateUI(")")}</h3>
                <p className="card-subtitle">{translateUI("Available in Daily Attendance work selection")}</p>
              </div>
            </div>
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{translateUI("Category Name")}</th>
                    <th>{translateUI("Status")}</th>
                    <th className="text-right">{translateUI("Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{cat.name}</div>
                        {cat.description && (
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {cat.description}
                          </div>
                        )}
                      </td>
                      <td>
                        {cat.is_active ? (
                          <span className="badge badge-green">{translateUI("Active")}</span>
                        ) : (
                          <span className="badge badge-gray">{translateUI("Inactive")}</span>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="row-actions">
                          {canEdit && <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title={translateUI("Edit Category")}
                            onClick={() => openEdit(cat)}
                          >
                            <Edit2 size={15} />
                          </button>}
                          {canEdit && <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title={cat.is_active ? translateUI('Deactivate') : translateUI('Activate')}
                            onClick={() => handleToggleActive(cat)}
                          >
                            <Power
                              size={15}
                              color={cat.is_active ? '#d97706' : 'var(--green-700)'}
                            />
                          </button>}
                          {canDelete && <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title={translateUI("Delete Category")}
                            onClick={() => setConfirmDelete({ open: true, cat })}
                          >
                            <Trash2 size={15} color="#dc2626" />
                          </button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Work Breakdown by Date Range */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <BarChart3 size={18} color="var(--green-700)" />{translateUI("Work Allocation & Expense Breakdown")}</h3>
                <p className="card-subtitle">
                  {formatDisplayDate(rangeStart)}{translateUI(" to ")}{formatDisplayDate(rangeEnd)}
                </p>
              </div>
            </div>
            <div className="filter-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="form-label" style={{ margin: 0 }}>{translateUI("From:")}</span>
                <input
                  type="date"
                  className="form-control"
                  style={{ width: 'auto' }}
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="form-label" style={{ margin: 0 }}>{translateUI("To:")}</span>
                <input
                  type="date"
                  className="form-control"
                  style={{ width: 'auto' }}
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                />
              </div>
            </div>
            {workSummary.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No work recorded in selected range")}</h3>
                <p>{translateUI("Mark attendance with work categories to see expense breakdown.")}</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Work Performed")}</th>
                      <th className="text-center">{translateUI("Man-Days")}</th>
                      <th className="text-right">{translateUI("Total Expense")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workSummary.map((item) => (
                      <tr key={item.name}>
                        <td>
                          <strong>{item.name}</strong>
                        </td>
                        <td className="text-center">{item.manDays}</td>
                        <td className="text-right">
                          <strong>{formatCurrency(item.expense)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{translateUI("Total")}</td>
                      <td className="text-center">
                        {workSummary.reduce((s, i) => s + i.manDays, 0)}
                      </td>
                      <td className="text-right">
                        {formatCurrency(
                          workSummary.reduce((s, i) => s + i.expense, 0)
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCat ? translateUI('Edit Work Category') : translateUI('Add Work Category')}
        size="sm"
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
              form="work-cat-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? translateUI("Saving...") : translateUI("Save Category")}
            </button>
          </>
        }
      >
        <form id="work-cat-form" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-group">
            <label className="form-label">{translateUI("Category Name")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              type="text"
              className="form-control"
              placeholder={translateUI("e.g. Irrigation Maintenance")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">{translateUI("Description")}</label>
            <textarea
              className="form-control"
              placeholder={translateUI("Short description of this plantation task")}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            />
            <span>{translateUI("Active (available in Daily Attendance)")}</span>
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmDelete.open}
        onClose={() => setConfirmDelete({ open: false, cat: null })}
        onConfirm={handleDelete}
        loading={deleting}
        title={translateUI("Delete Work Category")}
        confirmLabel="Delete"
        message={`Delete "${confirmDelete.cat?.name}"? Existing attendance rows will keep their saved work text.`}
      />
    </div>
  );
}
