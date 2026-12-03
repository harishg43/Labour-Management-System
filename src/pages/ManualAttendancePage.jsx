import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import Modal from '../components/Modal';
import { useToast } from '../contexts/ToastContext';
import {
  createAttendanceRecords,
  deleteAttendanceRecord,
  fetchAttendanceByDate,
  fetchAttendanceNameSuggestions,
  fetchLands,
  fetchLabourers,
  updateAttendanceRecord,
} from '../services/api';
import { calculateAttendanceSalary, roundCurrency } from '../utils/calculations';
import { formatDisplayDate, toISODate } from '../utils/dateUtils';
import { formatCurrency } from '../utils/formatters';

const STATUSES = ['Present', 'Absent', 'Half Day', 'Leave'];
const EMPTY_FORM = {
  labourer_id: '',
  labourer_name: '',
  land_id: '',
  land_name: '',
  status: 'Present',
  work_performed: '',
  daily_salary_snapshot: '',
  notes: '',
};

const normalized = (value) => (value || '').trim().toLocaleLowerCase();

export default function ManualAttendancePage() {
  const toast = useToast();
  const [selectedDate, setSelectedDate] = useState(toISODate());
  const [labourers, setLabourers] = useState([]);
  const [lands, setLands] = useState([]);
  const [records, setRecords] = useState([]);
  const [previousNames, setPreviousNames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingRecord, setDeletingRecord] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [labs, landRows, attendanceRows, nameRows] = await Promise.all([
        fetchLabourers(),
        fetchLands(),
        fetchAttendanceByDate(selectedDate),
        fetchAttendanceNameSuggestions(),
      ]);
      setLabourers(labs);
      setLands(landRows);
      setRecords(attendanceRows);
      setPreviousNames(nameRows);
    } catch (error) {
      toast.error(error.message || 'Could not load attendance.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, toast]);

  useEffect(() => { load(); }, [load]);

  const labourerSuggestions = useMemo(() => Array.from(new Set([
    ...labourers.map((item) => item.name),
    ...previousNames.map((item) => item.labourer_name),
    ...records.map((item) => item.labourer_name || item.labourers?.name),
  ].filter(Boolean))), [labourers, previousNames, records]);

  const landSuggestions = useMemo(() => Array.from(new Set([
    ...lands.map((item) => item.name),
    ...previousNames.map((item) => item.land_name),
    ...records.map((item) => item.land_name || item.lands?.name),
  ].filter(Boolean))), [lands, previousNames, records]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return records.filter((row) => {
      const name = row.labourer_name || row.labourers?.name || '';
      const land = row.land_name || row.lands?.name || '';
      return !query || `${name} ${land} ${row.work_performed || ''} ${row.notes || ''}`.toLowerCase().includes(query);
    });
  }, [records, search]);

  const expense = useMemo(() => roundCurrency(records.reduce(
    (sum, row) => sum + Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot)),
    0
  )), [records]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      labourer_id: row.labourer_id || '',
      labourer_name: row.labourer_name || row.labourers?.name || '',
      land_id: row.land_id || '',
      land_name: row.land_name || row.lands?.name || '',
      status: row.status,
      work_performed: row.work_performed || '',
      daily_salary_snapshot: String(row.daily_salary_snapshot ?? ''),
      notes: row.notes || '',
    });
    setModalOpen(true);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.labourer_name.trim()) {
      toast.error('Enter a labour name.');
      return;
    }
    const salary = Number(form.daily_salary_snapshot);
    if (!Number.isFinite(salary) || salary < 0) {
      toast.error('Enter a valid non-negative daily salary.');
      return;
    }
    const land = lands.find((item) => normalized(item.name) === normalized(form.land_name));
    const payload = {
      labourer_id: form.labourer_id || null,
      labourer_name: form.labourer_name.trim(),
      land_id: land?.id || form.land_id || null,
      land_name: form.land_name.trim(),
      attendance_date: selectedDate,
      status: form.status,
      work_performed: form.work_performed.trim(),
      daily_salary_snapshot: salary,
      notes: form.notes.trim(),
    };
    setSaving(true);
    try {
      if (editing) await updateAttendanceRecord(editing.id, payload);
      else await createAttendanceRecords([payload]);
      toast.success(editing ? 'Attendance entry updated.' : 'Attendance entry saved.');
      setModalOpen(false);
      await load();
    } catch (error) {
      toast.error(error.message || 'Could not save attendance entry.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deletingRecord) return;
    setDeleting(true);
    try {
      await deleteAttendanceRecord(deletingRecord.id);
      toast.success('Attendance entry deleted.');
      setDeletingRecord(null);
      await load();
    } catch (error) {
      toast.error(error.message || 'Could not delete attendance entry.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>Daily Attendance</h2>
          <p>Enter labour and land names freely. Suggestions never require a selection.</p>
        </div>
        <div className="page-actions">
          <label className="form-label" htmlFor="attendance-date">Date</label>
          <input id="attendance-date" type="date" className="form-control" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} />
          <button type="button" className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Add Entry</button>
        </div>
      </div>

      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card"><div><div className="stat-label">Present</div><div className="stat-value">{records.filter((row) => row.status === 'Present').length}</div></div></div>
        <div className="stat-card"><div><div className="stat-label">Absent</div><div className="stat-value">{records.filter((row) => row.status === 'Absent').length}</div></div></div>
        <div className="stat-card"><div><div className="stat-label">Half Day</div><div className="stat-value">{records.filter((row) => row.status === 'Half Day').length}</div></div></div>
        <div className="stat-card"><div><div className="stat-label">Daily Labour Expense</div><div className="stat-value">{formatCurrency(expense)}</div><div className="stat-sub">{formatDisplayDate(selectedDate)}</div></div></div>
      </div>

      <div className="card">
        <div className="card-header">
          <div><h3 className="card-title"><CalendarCheck size={18} color="var(--green-700)" /> Entries for {formatDisplayDate(selectedDate)}</h3><p className="card-subtitle">{records.length} attendance records</p></div>
        </div>
        <div className="filter-bar">
          <div className="search-input-wrap"><Search size={16} /><input className="form-control" placeholder="Search labour, land, work, or notes..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        </div>
        {loading ? <LoadingSpinner label="Loading attendance..." /> : filtered.length === 0 ? (
          <div className="empty-state"><div className="empty-state-icon"><CalendarCheck size={22} /></div><h3>No attendance entries</h3><p>Add one or more entries for this date. Names can be entered manually.</p></div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead><tr><th>Labour Name</th><th>Land</th><th>Status</th><th>Work Description</th><th className="text-right">Daily Salary</th><th className="text-right">Earned</th><th>Notes</th><th className="text-right">Actions</th></tr></thead>
              <tbody>{filtered.map((row) => {
                const name = row.labourer_name || row.labourers?.name || '—';
                return <tr key={row.id}>
                  <td><strong>{name}</strong></td>
                  <td>{row.land_name || row.lands?.name || '—'}</td>
                  <td><span className={`badge ${row.status === 'Present' ? 'badge-green' : row.status === 'Half Day' ? 'badge-amber' : 'badge-gray'}`}>{row.status}</span></td>
                  <td>{row.work_performed || '—'}</td>
                  <td className="text-right">{formatCurrency(row.daily_salary_snapshot)}</td>
                  <td className="text-right"><strong>{formatCurrency(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot))}</strong></td>
                  <td>{row.notes || '—'}</td>
                  <td className="text-right"><div className="row-actions">
                    <button className="btn btn-ghost btn-icon" title="Edit entry" onClick={() => openEdit(row)}><Pencil size={15} /></button>
                    <button className="btn btn-ghost btn-icon" title="Delete entry" onClick={() => setDeletingRecord(row)}><Trash2 size={15} color="#dc2626" /></button>
                  </div></td>
                </tr>;
              })}</tbody>
              <tfoot><tr><td colSpan={5}>Total expense</td><td className="text-right">{formatCurrency(expense)}</td><td colSpan={2} /></tr></tfoot>
            </table>
          </div>
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Attendance Entry' : 'Add Attendance Entry'}
        footer={<>
          <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
          <button type="submit" form="manual-attendance-form" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Entry'}</button>
        </>}
      >
        <form id="manual-attendance-form" className="form-grid" onSubmit={save}>
          <div className="form-group">
            <label className="form-label">Labour Name <span className="required">*</span></label>
            <input className="form-control" list="labour-name-suggestions" value={form.labourer_name} onChange={(event) => {
              const nextName = event.target.value;
              const known = labourers.find((item) => normalized(item.name) === normalized(nextName));
              setForm((current) => ({
                ...current,
                labourer_name: nextName,
                labourer_id: normalized(nextName) === normalized(current.labourer_name) ||
                  current.labourer_id === known?.id ? current.labourer_id : '',
              }));
            }} required autoComplete="off" />
            <datalist id="labour-name-suggestions">{labourerSuggestions.map((name) => <option key={name} value={name} />)}</datalist>
            <span className="form-hint">Optional suggestions from prior records; you may type any name.</span>
          </div>
          <div className="form-group">
            <label className="form-label">Link to labour profile (optional)</label>
            <select className="form-control" value={form.labourer_id} onChange={(event) => {
              const profile = labourers.find((item) => item.id === event.target.value);
              setForm((current) => ({
                ...current,
                labourer_id: profile?.id || '',
                labourer_name: profile?.name || current.labourer_name,
                daily_salary_snapshot: profile && !editing ? String(profile.daily_salary) : current.daily_salary_snapshot,
              }));
            }}>
              <option value="">Keep as manually entered name</option>
              {labourers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Land Name</label>
            <input className="form-control" list="land-name-suggestions" value={form.land_name} onChange={(event) => {
              const nextName = event.target.value;
              const linkedLand = lands.find((item) => normalized(item.name) === normalized(nextName));
              setForm({
                ...form,
                land_name: nextName,
                land_id: linkedLand?.id || (normalized(nextName) === normalized(form.land_name) ? form.land_id : ''),
              });
            }} autoComplete="off" />
            <datalist id="land-name-suggestions">{landSuggestions.map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          <div className="form-group">
            <label className="form-label">Attendance</label>
            <select className="form-control" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
          </div>
          <div className="form-group">
            <label className="form-label">Daily Salary (₹)</label>
            <input type="number" min="0" step="0.01" className="form-control" value={form.daily_salary_snapshot} onChange={(event) => setForm({ ...form, daily_salary_snapshot: event.target.value })} required />
            <span className="form-hint">Saved on this record so later salary changes do not affect its history. Earned: {formatCurrency(calculateAttendanceSalary(form.status, form.daily_salary_snapshot))}</span>
          </div>
          <div className="form-group full-width">
            <label className="form-label">Work Description</label>
            <input className="form-control" value={form.work_performed} onChange={(event) => setForm({ ...form, work_performed: event.target.value })} placeholder="Describe the work performed" />
          </div>
          <div className="form-group full-width">
            <label className="form-label">Notes</label>
            <textarea className="form-control" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </div>
        </form>
      </Modal>
      <ConfirmDialog isOpen={Boolean(deletingRecord)} onClose={() => setDeletingRecord(null)} onConfirm={remove} loading={deleting} title="Delete Attendance Entry" confirmLabel="Delete" message={`Delete attendance entry for ${deletingRecord?.labourer_name || deletingRecord?.labourers?.name || 'this labourer'}?`} />
    </div>
  );
}
