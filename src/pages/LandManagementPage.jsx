import { t as translateUI } from '../utils/i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import { useToast } from '../contexts/ToastContext';
import { createLand, deleteLand, fetchAllAttendance, fetchLands, updateLand } from '../services/api';
import { formatCurrency } from '../utils/formatters';
import { useAuth } from '../contexts/AuthContext';
import { canAccess } from '../utils/permissions';

const EMPTY_FORM = { name: '', location: '', area: '', notes: '' };

export default function LandManagementPage() {
  const { profile } = useAuth();
  const canAdd = canAccess(profile, 'lands', 'add');
  const canEdit = canAccess(profile, 'lands', 'edit');
  const canDelete = canAccess(profile, 'lands', 'delete');
  const canViewAttendance = canAccess(profile, 'attendance') || canAccess(profile, 'reports');
  const toast = useToast();
  const [lands, setLands] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingLand, setDeletingLand] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [landRows, attendanceRows] = await Promise.all([
        fetchLands(),
        canViewAttendance ? fetchAllAttendance() : Promise.resolve([]),
      ]);
      setLands(landRows);
      setAttendance(attendanceRows);
    } catch (error) {
      toast.error(error.message || 'Could not load lands.');
    } finally {
      setLoading(false);
    }
  }, [canViewAttendance, toast]);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return lands.filter((land) =>
      !query || `${land.name} ${land.location}`.toLowerCase().includes(query)
    ).map((land) => {
      const records = attendance.filter((row) => row.land_id === land.id);
      return {
        ...land,
        entries: records.length,
        expense: records.reduce((sum, row) => sum + Number(row.earned_salary || 0), 0),
      };
    });
  }, [lands, attendance, search]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (land) => {
    setEditing(land);
    setForm({
      name: land.name || '',
      location: land.location || '',
      area: land.area == null ? '' : String(land.area),
      notes: land.notes || '',
    });
    setModalOpen(true);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast.error('Enter a land name.');
      return;
    }
    if (form.area !== '' && (!Number.isFinite(Number(form.area)) || Number(form.area) < 0)) {
      toast.error('Area must be a non-negative number.');
      return;
    }
    setSaving(true);
    try {
      if (editing) await updateLand(editing.id, form);
      else await createLand(form);
      toast.success(editing ? 'Land details updated.' : 'Land added.');
      setModalOpen(false);
      await load();
    } catch (error) {
      toast.error(error.message || 'Could not save land.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deletingLand) return;
    setDeleting(true);
    try {
      await deleteLand(deletingLand.id);
      toast.success('Land deleted.');
      setDeletingLand(null);
      await load();
    } catch (error) {
      toast.error(error.message || 'Could not delete land.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI("Land Management")}</h2>
          <p>{translateUI("Manage plantation locations and review their recorded labour expenses.")}</p>
        </div>
        <div className="page-actions">
          {canAdd && <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Plus size={16} />{translateUI("Add Land")}</button>
          }
        </div>
      </div>

      <div className="card">
        <div className="filter-bar">
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              className="form-control"
              placeholder={translateUI("Search land or location...")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
        {loading ? <LoadingSpinner label="Loading lands..." /> : rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon"><MapPin size={22} /></div>
            <h3>{translateUI("No lands found")}</h3>
            <p>{translateUI("Add a plantation land to start tracking location-wise expenses.")}</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead><tr>
                <th>{translateUI("Land Name")}</th><th>{translateUI("Location")}</th><th>{translateUI("Area")}</th>
                <th className="text-right">{translateUI("Entries")}</th><th className="text-right">{translateUI("Recorded Expense")}</th>
                <th className="text-right">{translateUI("Actions")}</th>
              </tr></thead>
              <tbody>{rows.map((land) => (
                <tr key={land.id}>
                  <td><strong>{land.name}</strong>{land.notes && <div className="form-hint">{land.notes}</div>}</td>
                  <td>{land.location || '-'}</td>
                  <td>{land.area == null ? '-' : land.area}</td>
                  <td className="text-right">{land.entries}</td>
                  <td className="text-right"><strong>{formatCurrency(land.expense)}</strong></td>
                  <td className="text-right"><div className="row-actions">
                    {canEdit && <button className="btn btn-ghost btn-icon" title={translateUI("Edit land")} onClick={() => openEdit(land)}><Pencil size={15} /></button>}
                    {canDelete && <button className="btn btn-ghost btn-icon" title={translateUI("Delete land")} onClick={() => setDeletingLand(land)}><Trash2 size={15} color="#dc2626" /></button>}
                  </div></td>
                </tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={4}>{translateUI("Combined recorded land expense")}</td><td className="text-right">{formatCurrency(rows.reduce((sum, land) => sum + land.expense, 0))}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? translateUI('Edit Land') : translateUI('Add Land')}
        footer={<>
          <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>{translateUI("Cancel")}</button>
          <button type="submit" form="land-form" className="btn btn-primary" disabled={saving}>{saving ? translateUI("Saving...") : translateUI("Save Land")}</button>
        </>}
      >
        <form id="land-form" className="form-grid" onSubmit={save}>
          <div className="form-group">
            <label className="form-label">{translateUI("Land Name ")}<span className="required">{translateUI("*")}</span></label>
            <input className="form-control" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </div>
          <div className="form-group">
            <label className="form-label">{translateUI("Location")}</label>
            <input className="form-control" value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">{translateUI("Area (optional)")}</label>
            <input type="number" min="0" step="any" className="form-control" value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} />
          </div>
          <div className="form-group full-width">
            <label className="form-label">{translateUI("Notes")}</label>
            <textarea className="form-control" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        isOpen={Boolean(deletingLand)}
        onClose={() => setDeletingLand(null)}
        onConfirm={remove}
        loading={deleting}
        title={translateUI("Delete Land")}
        confirmLabel="Delete Land"
        message={`Delete ${deletingLand?.name}? Linked attendance and advance records will be preserved with their recorded land name, but will no longer be linked to this land.`}
      />
    </div>
  );
}
