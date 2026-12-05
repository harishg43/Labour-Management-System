import { t as translateUI, translateExact } from '../utils/i18n';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  CheckSquare,
  Edit2,
  Trash2,
  Search,
  Lock,
  PlusCircle,
  Save,
} from 'lucide-react';
import {
  fetchLabourers,
  fetchWorkCategories,
  fetchAttendanceByDate,
  createAttendanceRecords,
  updateAttendanceRecord,
  deleteAttendanceRecord,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import { AttendanceBadge } from '../components/StatusBadge';
import { formatCurrency } from '../utils/formatters';
import { formatDisplayDate, toISODate } from '../utils/dateUtils';
import {
  ATTENDANCE_STATUSES,
  DEFAULT_WORK_CATEGORIES,
  calculateAttendanceSalary,
  roundCurrency,
} from '../utils/calculations';

export default function DailyAttendancePage() {
  const { canAdjustSalary } = useAuth();
  const toast = useToast();

  const [selectedDate, setSelectedDate] = useState(toISODate());
  const [labourers, setLabourers] = useState([]);
  const [workCategories, setWorkCategories] = useState([]);
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [loading, setLoading] = useState(true);

  // Quick bulk entry state mapped by labourerId
  const [drafts, setDrafts] = useState({});
  const [bulkDefaultWork, setBulkDefaultWork] = useState('Cardamom Harvesting');
  const [savingBulk, setSavingBulk] = useState(false);

  // Table search & status filter
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Single Add / Edit Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [singleForm, setSingleForm] = useState({
    labourer_id: '',
    status: 'Present',
    work_performed: 'Cardamom Harvesting',
    daily_salary_snapshot: '',
    notes: '',
  });
  const [savingSingle, setSavingSingle] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState({ open: false, row: null });
  const [deleting, setDeleting] = useState(false);

  const categoryOptions = useMemo(() => {
    const active = workCategories.filter((c) => c.is_active !== false);
    if (active.length > 0) return active;
    return DEFAULT_WORK_CATEGORIES.map((name) => ({ id: null, name }));
  }, [workCategories]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [labs, cats, att] = await Promise.all([
        fetchLabourers(),
        fetchWorkCategories(),
        fetchAttendanceByDate(selectedDate),
      ]);
      setLabourers(labs);
      setWorkCategories(cats);
      setAttendanceRows(att);
    } catch (err) {
      toast.error(err.message || 'Failed to load attendance data.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const recordedLabourerIds = useMemo(
    () => new Set(attendanceRows.map((r) => r.labourer_id)),
    [attendanceRows]
  );

  // Active labourers without attendance on the selected date (prevents duplicates)
  const unmarkedActiveLabourers = useMemo(() => {
    return labourers.filter(
      (l) => l.status === 'Active' && !recordedLabourerIds.has(l.id)
    );
  }, [labourers, recordedLabourerIds]);

  // Initialize draft rows whenever unmarkedActiveLabourers or selectedDate changes
  useEffect(() => {
    const defaultCat = categoryOptions[0]?.name || 'Cardamom Harvesting';
    setBulkDefaultWork(defaultCat);
    const nextDrafts = {};
    for (const l of unmarkedActiveLabourers) {
      nextDrafts[l.id] = {
        selected: true,
        status: 'Present',
        work_performed: defaultCat,
        daily_salary_snapshot: String(l.daily_salary),
        notes: '',
      };
    }
    setDrafts(nextDrafts);
  }, [unmarkedActiveLabourers, categoryOptions, selectedDate]);

  const updateDraft = (labourerId, patch) => {
    setDrafts((prev) => ({
      ...prev,
      [labourerId]: {
        ...prev[labourerId],
        ...patch,
      },
    }));
  };

  const applyWorkToAllUnmarked = (workName) => {
    setBulkDefaultWork(workName);
    setDrafts((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        next[key] = { ...next[key], work_performed: workName };
      }
      return next;
    });
  };

  const applyStatusToSelected = (status) => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (next[key].selected) {
          next[key] = { ...next[key], status };
        }
      }
      return next;
    });
  };

  const toggleSelectAll = (checked) => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        next[key] = { ...next[key], selected: checked };
      }
      return next;
    });
  };

  const resolveCategoryId = (workName) => {
    const match = workCategories.find((c) => c.name === workName);
    return match ? match.id : null;
  };

  const handleSaveBulk = async () => {
    const selectedEntries = unmarkedActiveLabourers.filter(
      (l) => drafts[l.id]?.selected
    );
    if (selectedEntries.length === 0) {
      toast.info('Please select at least one labourer to mark attendance.');
      return;
    }

    const records = selectedEntries.map((l) => {
      const d = drafts[l.id];
      const salaryVal = canAdjustSalary
        ? Number(d.daily_salary_snapshot)
        : Number(l.daily_salary);
      return {
        labourer_id: l.id,
        attendance_date: selectedDate,
        status: d.status,
        work_category_id: resolveCategoryId(d.work_performed),
        work_performed: d.work_performed || 'Cardamom Harvesting',
        daily_salary_snapshot: Number.isNaN(salaryVal) ? Number(l.daily_salary) : salaryVal,
        notes: d.notes || '',
      };
    });

    setSavingBulk(true);
    try {
      await createAttendanceRecords(records);
      toast.success(
        `Saved attendance for ${records.length} labourer${records.length > 1 ? 's' : ''} on ${formatDisplayDate(selectedDate)}.`
      );
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save attendance.');
    } finally {
      setSavingBulk(false);
    }
  };

  const openSingleAddModal = () => {
    if (unmarkedActiveLabourers.length === 0) {
      toast.info('All active labourers already have attendance marked for this date.');
      return;
    }
    const first = unmarkedActiveLabourers[0];
    setEditingRow(null);
    setSingleForm({
      labourer_id: first.id,
      status: 'Present',
      work_performed: categoryOptions[0]?.name || 'Cardamom Harvesting',
      daily_salary_snapshot: String(first.daily_salary),
      notes: '',
    });
    setEditModalOpen(true);
  };

  const openEditModal = (row) => {
    setEditingRow(row);
    setSingleForm({
      labourer_id: row.labourer_id,
      status: row.status,
      work_performed: row.work_performed,
      daily_salary_snapshot: String(row.daily_salary_snapshot),
      notes: row.notes || '',
    });
    setEditModalOpen(true);
  };

  const handleSaveSingle = async (e) => {
    e.preventDefault();
    if (!singleForm.labourer_id) {
      toast.error('Please select a labourer.');
      return;
    }

    setSavingSingle(true);
    try {
      if (editingRow) {
        const salaryVal = canAdjustSalary
          ? Number(singleForm.daily_salary_snapshot)
          : Number(editingRow.daily_salary_snapshot);
        await updateAttendanceRecord(editingRow.id, {
          status: singleForm.status,
          work_category_id: resolveCategoryId(singleForm.work_performed),
          work_performed: singleForm.work_performed,
          daily_salary_snapshot: salaryVal,
          notes: singleForm.notes,
        });
        toast.success('Attendance record updated.');
      } else {
        const lab = labourers.find((l) => l.id === singleForm.labourer_id);
        const salaryVal = canAdjustSalary
          ? Number(singleForm.daily_salary_snapshot)
          : Number(lab?.daily_salary ?? 0);
        await createAttendanceRecords([
          {
            labourer_id: singleForm.labourer_id,
            attendance_date: selectedDate,
            status: singleForm.status,
            work_category_id: resolveCategoryId(singleForm.work_performed),
            work_performed: singleForm.work_performed,
            daily_salary_snapshot: salaryVal,
            notes: singleForm.notes,
          },
        ]);
        toast.success('Attendance record added.');
      }
      setEditModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Could not save attendance record.');
    } finally {
      setSavingSingle(false);
    }
  };

  const handleDeleteRow = async () => {
    if (!confirmDelete.row) return;
    setDeleting(true);
    try {
      await deleteAttendanceRecord(confirmDelete.row.id);
      toast.success('Attendance record removed.');
      setConfirmDelete({ open: false, row: null });
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Could not delete attendance record.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredTableRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attendanceRows.filter((r) => {
      const matchesStatus = statusFilter === 'All' || r.status === statusFilter;
      const name = r.labourers?.name?.toLowerCase() || '';
      const code = r.labourers?.labour_code?.toLowerCase() || '';
      const work = r.work_performed?.toLowerCase() || '';
      return (
        matchesStatus && (!q || name.includes(q) || code.includes(q) || work.includes(q))
      );
    });
  }, [attendanceRows, search, statusFilter]);

  const dayStats = useMemo(() => {
    const present = attendanceRows.filter((r) => r.status === 'Present').length;
    const halfDay = attendanceRows.filter((r) => r.status === 'Half Day').length;
    const absent = attendanceRows.filter((r) => r.status === 'Absent').length;
    const expense = roundCurrency(
      attendanceRows.reduce((s, r) => s + Number(r.earned_salary || 0), 0)
    );
    return { present, halfDay, absent, expense };
  }, [attendanceRows]);

  const selectedBulkCount = unmarkedActiveLabourers.filter(
    (l) => drafts[l.id]?.selected
  ).length;
  const allUnmarkedSelected =
    unmarkedActiveLabourers.length > 0 &&
    selectedBulkCount === unmarkedActiveLabourers.length;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI("Daily Attendance & Work Entry")}</h2>
          <p>{translateUI("Quickly record attendance for multiple labourers on")}{' '}
            <strong>{formatDisplayDate(selectedDate)}</strong>{translateUI("with automatic salary calculation")}</p>
        </div>
        <div className="page-actions">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label htmlFor="att-date" className="form-label" style={{ margin: 0 }}>{translateUI("Date:")}</label>
            <input
              id="att-date"
              type="date"
              className="form-control"
              style={{ width: 'auto' }}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={openSingleAddModal}
          >
            <PlusCircle size={15} />{translateUI("Single Entry")}</button>
        </div>
      </div>

      {/* Date Summary Strip */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Marked Present")}</div>
            <div className="stat-value">{dayStats.present}</div>
          </div>
          <span className="badge badge-green">{translateUI("100% Wage")}</span>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Half Day")}</div>
            <div className="stat-value">{dayStats.halfDay}</div>
          </div>
          <span className="badge badge-amber">{translateUI("50% Wage")}</span>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Absent")}</div>
            <div className="stat-value">{dayStats.absent}</div>
          </div>
          <span className="badge badge-red">{translateUI("₹0 Wage")}</span>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Expense (")}{formatDisplayDate(selectedDate)}{translateUI(")")}</div>
            <div className="stat-value">{formatCurrency(dayStats.expense)}</div>
          </div>
          <span className="badge badge-blue">{attendanceRows.length}{translateUI(" Recorded")}</span>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading daily attendance..." />
      ) : (
        <>
          {/* Quick Multi-Labourer Entry Section */}
          <div className="card" style={{ marginBottom: 22 }}>
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <CheckSquare size={18} color="var(--green-700)" />{translateUI("Quick Daily Attendance Entry (")}{unmarkedActiveLabourers.length}{translateUI("Remaining)")}</h3>
                <p className="card-subtitle">{translateUI("Already-recorded labourers are automatically excluded to prevent duplicates.")}{!canAdjustSalary && ' Daily salary adjustment requires Admin/Adjust permission.'}
                </p>
              </div>
              {unmarkedActiveLabourers.length > 0 && (
                <div className="page-actions">
                  <select
                    className="form-control"
                    style={{ width: 'auto' }}
                    value={bulkDefaultWork}
                    onChange={(e) => applyWorkToAllUnmarked(e.target.value)}
                    title={translateUI("Apply work category to all unmarked rows")}
                  >
                    {categoryOptions.map((c) => (
                      <option key={c.name} value={c.name}>{translateUI("Set All Work:")}{c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => applyStatusToSelected('Present')}
                  >{translateUI("All Present")}</button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSaveBulk}
                    disabled={savingBulk || selectedBulkCount === 0}
                  >
                    <Save size={15} />
                    {savingBulk
                      ? 'Saving...'
                      : `Save Selected (${selectedBulkCount})`}
                  </button>
                </div>
              )}
            </div>

            {unmarkedActiveLabourers.length === 0 ? (
              <div className="card-body">
                <div className="alert alert-info" style={{ marginBottom: 0 }}>
                  <CalendarCheck size={18} />
                  <span>
                    {labourers.filter((l) => l.status === 'Active').length === 0
                      ? 'No active labourers registered yet. Add labourers in Labour Management first.'
                      : `All active labourers already have attendance recorded for ${formatDisplayDate(selectedDate)}. Use Edit in the table below to make changes.`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 40 }}>
                        <input
                          type="checkbox"
                          checked={allUnmarkedSelected}
                          onChange={(e) => toggleSelectAll(e.target.checked)}
                          aria-label={translateUI("Select all unmarked labourers")}
                        />
                      </th>
                      <th>{translateUI("Labourer")}</th>
                      <th>{translateUI("Attendance Status")}</th>
                      <th>{translateUI("Work Performed")}</th>
                      <th>{translateUI("Daily Salary")}{' '}
                        {!canAdjustSalary && <Lock size={12} title={translateUI("Locked by permissions")} />}
                      </th>
                      <th className="text-right">{translateUI("Earned")}</th>
                      <th>{translateUI("Notes")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unmarkedActiveLabourers.map((l) => {
                      const d = drafts[l.id] || {
                        selected: true,
                        status: 'Present',
                        work_performed: bulkDefaultWork,
                        daily_salary_snapshot: String(l.daily_salary),
                        notes: '',
                      };
                      const earnedPreview = calculateAttendanceSalary(
                        d.status,
                        canAdjustSalary ? d.daily_salary_snapshot : l.daily_salary
                      );
                      return (
                        <tr key={l.id}>
                          <td>
                            <input
                              type="checkbox"
                              checked={Boolean(d.selected)}
                              onChange={(e) =>
                                updateDraft(l.id, { selected: e.target.checked })
                              }
                              aria-label={`Select ${l.name}`}
                            />
                          </td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{l.name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {l.labour_code}
                            </div>
                          </td>
                          <td>
                            <div className="status-pills">
                              {ATTENDANCE_STATUSES.map((st) => {
                                const cls =
                                  d.status === st
                                    ? st === 'Present'
                                      ? 'active-present'
                                      : st === 'Half Day'
                                      ? 'active-half'
                                      : 'active-absent'
                                    : '';
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    className={`status-pill-btn ${cls}`}
                                    onClick={() => updateDraft(l.id, { status: st })}
                                  >
                                    {translateExact(st)}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td>
                            <select
                              className="form-control"
                              style={{ minWidth: 175 }}
                              value={d.work_performed}
                              onChange={(e) =>
                                updateDraft(l.id, { work_performed: e.target.value })
                              }
                            >
                              {categoryOptions.map((c) => (
                                <option key={c.name} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="form-control"
                              style={{ width: 105 }}
                              value={d.daily_salary_snapshot}
                              disabled={!canAdjustSalary}
                              onChange={(e) =>
                                updateDraft(l.id, {
                                  daily_salary_snapshot: e.target.value,
                                })
                              }
                            />
                          </td>
                          <td className="text-right">
                            <strong style={{ color: 'var(--green-800)' }}>
                              {formatCurrency(earnedPreview)}
                            </strong>
                          </td>
                          <td>
                            <input
                              type="text"
                              className="form-control"
                              style={{ minWidth: 135 }}
                              placeholder={translateUI("Optional notes")}
                              value={d.notes}
                              onChange={(e) =>
                                updateDraft(l.id, { notes: e.target.value })
                              }
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recorded Attendance Table for Selected Date */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">{translateUI("Recorded Attendance —")}{formatDisplayDate(selectedDate)}
                </h3>
                <p className="card-subtitle">
                  {attendanceRows.length}{translateUI("attendance entries recorded for this date")}</p>
              </div>
            </div>

            <div className="filter-bar">
              <div className="search-input-wrap">
                <Search size={16} />
                <input
                  type="text"
                  className="form-control"
                  placeholder={translateUI("Filter by labourer name, ID, or work performed...")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="form-control"
                style={{ width: 'auto', minWidth: 150 }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">{translateUI("All Statuses")}</option>
                <option value="Present">{translateUI("Present")}</option>
                <option value="Half Day">{translateUI("Half Day")}</option>
                <option value="Absent">{translateUI("Absent")}</option>
              </select>
            </div>

            {filteredTableRows.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <CalendarCheck size={22} />
                </div>
                <h3>{translateUI("No attendance records for ")}{formatDisplayDate(selectedDate)}</h3>
                <p>{translateUI("Use the Quick Daily Attendance Entry panel above to record attendance.")}</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Labour ID")}</th>
                      <th>{translateUI("Labour Name")}</th>
                      <th>{translateUI("Status")}</th>
                      <th>{translateUI("Work Performed")}</th>
                      <th className="text-right">{translateUI("Daily Salary")}</th>
                      <th className="text-right">{translateUI("Earned Salary")}</th>
                      <th>{translateUI("Notes")}</th>
                      <th className="text-right">{translateUI("Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTableRows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <span className="badge badge-gray">
                            {row.labourers?.labour_code || '-'}
                          </span>
                        </td>
                        <td>
                          <Link
                            to={`/labourers/${row.labourer_id}`}
                            className="link-primary"
                          >
                            {row.labourers?.name || 'Labourer'}
                          </Link>
                        </td>
                        <td>
                          <AttendanceBadge status={row.status} />
                        </td>
                        <td>{row.work_performed}</td>
                        <td className="text-right">
                          {formatCurrency(row.daily_salary_snapshot)}
                          {row.salary_adjusted && (
                            <span
                              className="badge badge-blue"
                              style={{ marginLeft: 6, fontSize: 10.5 }}
                            >{translateUI("Adjusted")}</span>
                          )}
                        </td>
                        <td className="text-right">
                          <strong>{formatCurrency(row.earned_salary)}</strong>
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>
                          {row.notes || '-'}
                        </td>
                        <td className="text-right">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title={translateUI("Edit Attendance")}
                              onClick={() => openEditModal(row)}
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title={translateUI("Delete Attendance")}
                              onClick={() => setConfirmDelete({ open: true, row })}
                            >
                              <Trash2 size={16} color="#dc2626" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={5} className="text-right">{translateUI("Total Earned on")}{formatDisplayDate(selectedDate)}
                      </td>
                      <td className="text-right">
                        {formatCurrency(
                          filteredTableRows.reduce(
                            (s, r) => s + Number(r.earned_salary || 0),
                            0
                          )
                        )}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Single Add / Edit Attendance Modal */}
      <Modal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={
          editingRow
            ? `Edit Attendance — ${editingRow.labourers?.name}`
            : `Add Attendance — ${formatDisplayDate(selectedDate)}`
        }
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setEditModalOpen(false)}
              disabled={savingSingle}
            >{translateUI("Cancel")}</button>
            <button
              type="submit"
              form="single-attendance-form"
              className="btn btn-primary"
              disabled={savingSingle}
            >
              {savingSingle ? 'Saving...' : editingRow ? 'Update Attendance' : 'Save Attendance'}
            </button>
          </>
        }
      >
        <form id="single-attendance-form" onSubmit={handleSaveSingle} className="form-grid">
          <div className="form-group full-width">
            <label className="form-label">{translateUI("Labourer")}</label>
            {editingRow ? (
              <input
                type="text"
                className="form-control"
                value={`${editingRow.labourers?.name} (${editingRow.labourers?.labour_code})`}
                disabled
              />
            ) : (
              <select
                className="form-control"
                value={singleForm.labourer_id}
                onChange={(e) => {
                  const lab = labourers.find((l) => l.id === e.target.value);
                  setSingleForm({
                    ...singleForm,
                    labourer_id: e.target.value,
                    daily_salary_snapshot: lab ? String(lab.daily_salary) : '',
                  });
                }}
              >
                {unmarkedActiveLabourers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}{translateUI(" (")}{l.labour_code}{translateUI(") — ")}{formatCurrency(l.daily_salary)}{translateUI("/day")}</option>
                ))}
              </select>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Attendance Status")}</label>
            <select
              className="form-control"
              value={singleForm.status}
              onChange={(e) =>
                setSingleForm({ ...singleForm, status: e.target.value })
              }
            >
              {ATTENDANCE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {translateExact(st)}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Work Performed")}</label>
            <select
              className="form-control"
              value={singleForm.work_performed}
              onChange={(e) =>
                setSingleForm({ ...singleForm, work_performed: e.target.value })
              }
            >
              {categoryOptions.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Daily Salary (₹)")}{' '}
              {!canAdjustSalary && <Lock size={12} title={translateUI("Admin permission required")} />}
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              className="form-control"
              value={singleForm.daily_salary_snapshot}
              disabled={!canAdjustSalary}
              onChange={(e) =>
                setSingleForm({ ...singleForm, daily_salary_snapshot: e.target.value })
              }
            />
            <span className="form-hint">{translateUI("Calculated Earned Salary:")}{' '}
              <strong>
                {formatCurrency(
                  calculateAttendanceSalary(
                    singleForm.status,
                    singleForm.daily_salary_snapshot
                  )
                )}
              </strong>
            </span>
          </div>

          <div className="form-group full-width">
            <label className="form-label">{translateUI("Notes")}</label>
            <textarea
              className="form-control"
              placeholder={translateUI("Optional block number, harvest remarks, etc.")}
              value={singleForm.notes}
              onChange={(e) => setSingleForm({ ...singleForm, notes: e.target.value })}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmDelete.open}
        onClose={() => setConfirmDelete({ open: false, row: null })}
        onConfirm={handleDeleteRow}
        loading={deleting}
        title={translateUI("Delete Attendance Record")}
        confirmLabel="Delete"
        message={`Remove attendance record for ${confirmDelete.row?.labourers?.name} on ${formatDisplayDate(selectedDate)}?`}
      />
    </div>
  );
}
