import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet,
  Plus,
  Search,
  Edit2,
  Trash2,
  Download,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import {
  fetchLabourers,
  fetchAllAttendance,
  fetchSalaryPayments,
  fetchLabourAdvances,
  createSalaryPayment,
  updateSalaryPayment,
  deleteSalaryPayment,
} from '../services/api';
import { useToast } from '../contexts/ToastContext';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import { PaymentMethodBadge } from '../components/StatusBadge';
import { formatCurrency, formatCurrencyPDF } from '../utils/formatters';
import { addDaysISO, formatDisplayDate, getSundayToSaturdayWeek, toISODate } from '../utils/dateUtils';
import {
  PAYMENT_METHODS,
  calculateLabourSalaryLedger,
  calculateAttendanceSalary,
  roundCurrency,
} from '../utils/calculations';
import { exportTableToPDF, exportRowsToExcel, exportSalaryPaymentReceiptPDF } from '../utils/exportReports';

export default function SalaryManagementPage() {
  const toast = useToast();
  const [labourers, setLabourers] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [labourerFilter, setLabourerFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState(null);
  const [form, setForm] = useState({
    labourer_id: '',
    labourer_name: '',
    amount: '',
    payment_date: toISODate(),
    payment_method: 'Cash',
    week_start: getSundayToSaturdayWeek(toISODate()).startDate,
    week_end: getSundayToSaturdayWeek(toISODate()).endDate,
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState({ open: false, payment: null });
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [labs, att, pays, advs] = await Promise.all([
        fetchLabourers(),
        fetchAllAttendance(),
        fetchSalaryPayments(),
        fetchLabourAdvances(),
      ]);
      setLabourers(labs);
      setAttendance(att);
      setPayments(pays);
      setAdvances(advs);
    } catch (err) {
      toast.error(err.message || 'Failed to load salary records.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Keep manually entered names as separate ledger identities unless explicitly linked.
  const labourerLedgers = useMemo(() => {
    const people = new Map();
    for (const labourer of labourers) {
      people.set(`id:${labourer.id}`, { ...labourer, id: labourer.id, manualKey: null });
    }
    for (const row of [...attendance, ...payments, ...advances]) {
      const name = row.labourer_name || row.labourers?.name || '';
      if (!name.trim()) continue;
      const key = row.labourer_id
        ? `id:${row.labourer_id}`
        : `name:${name.trim().toLowerCase()}`;
      if (!people.has(key)) {
        people.set(key, {
          id: null,
          manualKey: key,
          name,
          status: 'Inactive',
        });
      }
    }
    return [...people.values()].map((person) => {
      const matchesPerson = (row) => person.id
        ? row.labourer_id === person.id
        : !row.labourer_id && (row.labourer_name || row.labourers?.name || '').trim().toLowerCase() === person.name.trim().toLowerCase();
      const labAtt = attendance.filter(matchesPerson);
      const labPays = payments.filter(matchesPerson);
      const labAdvs = advances.filter(matchesPerson);
      const ledger = calculateLabourSalaryLedger(labAtt, labPays, labAdvs);
      return {
        ...person,
        ...ledger,
      };
    });
  }, [labourers, attendance, payments, advances]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      const name = (p.labourer_name || p.labourers?.name || '').toLowerCase();
      const notes = (p.notes || '').toLowerCase();
      const matchesSearch = !q || name.includes(q) || notes.includes(q);
      const matchesLab = labourerFilter === 'All' || p.labourer_id === labourerFilter;
      const matchesFrom = !dateFrom || p.payment_date >= dateFrom;
      const matchesTo = !dateTo || p.payment_date <= dateTo;
      return matchesSearch && matchesLab && matchesFrom && matchesTo;
    });
  }, [payments, search, labourerFilter, dateFrom, dateTo]);

  const totals = useMemo(() => {
    return {
      earned: roundCurrency(
        labourerLedgers.reduce((s, l) => s + l.totalEarned, 0)
      ),
      advances: roundCurrency(
        labourerLedgers.reduce((s, l) => s + l.totalAdvances, 0)
      ),
      paid: roundCurrency(labourerLedgers.reduce((s, l) => s + l.totalPaid, 0)),
      pending: roundCurrency(
        labourerLedgers.reduce((s, l) => s + Math.max(0, l.remainingSalary), 0)
      ),
    };
  }, [labourerLedgers]);

  const openNewPayment = (preselectedPerson = '') => {
    const selectedLabourer = labourers.find((item) => item.id === preselectedPerson);
    const firstId = selectedLabourer?.id || (!preselectedPerson ? labourers[0]?.id || '' : '');
    const firstName = selectedLabourer?.name ||
      (typeof preselectedPerson === 'string' && preselectedPerson ? preselectedPerson : labourers[0]?.name || '');
    const week = getSundayToSaturdayWeek(toISODate());
    const matchesPerson = (row) => firstId
      ? row.labourer_id === firstId
      : !row.labourer_id && (row.labourer_name || row.labourers?.name || '').trim().toLowerCase() === firstName.trim().toLowerCase();
    const weekRows = attendance.filter((row) =>
      matchesPerson(row) && row.attendance_date >= week.startDate && row.attendance_date <= week.endDate
    );
    const earned = roundCurrency(weekRows.reduce((sum, row) =>
      sum + Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot)), 0
    ));
    const weekAdvances = advances.filter((row) =>
      matchesPerson(row) && row.advance_date >= week.startDate && row.advance_date <= week.endDate
    ).reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const weekPaid = payments.filter((row) =>
      matchesPerson(row) &&
      (row.week_start || getSundayToSaturdayWeek(row.payment_date).startDate) === week.startDate
    ).reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const defaultRemaining = Math.max(0, roundCurrency(earned - weekAdvances - weekPaid));
    setEditingPayment(null);
    setForm({
      labourer_id: firstId || '',
      labourer_name: firstName,
      amount: defaultRemaining ? String(defaultRemaining) : '',
      payment_date: toISODate(),
      payment_method: 'Cash',
      week_start: week.startDate,
      week_end: week.endDate,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditPayment = (p) => {
    setEditingPayment(p);
    setForm({
      labourer_id: p.labourer_id,
      labourer_name: p.labourer_name || p.labourers?.name || '',
      amount: String(p.amount),
      payment_date: p.payment_date,
      payment_method: p.payment_method,
      week_start: p.week_start || getSundayToSaturdayWeek(p.payment_date).startDate,
      week_end: p.week_end || getSundayToSaturdayWeek(p.payment_date).endDate,
      notes: p.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.labourer_name.trim()) {
      toast.error('Enter a labour name.');
      return;
    }
    const amt = Number(form.amount);
    if (Number.isNaN(amt) || amt <= 0) {
      toast.error('Please enter a payment amount greater than 0.');
      return;
    }

    setSaving(true);
    try {
      if (editingPayment) {
        await updateSalaryPayment(editingPayment.id, {
          ...form,
          labourer_name: form.labourer_name.trim(),
          week_end: addDaysISO(form.week_start, 6),
        });
        toast.success('Salary payment updated.');
      } else {
        await createSalaryPayment({
          ...form,
          labourer_name: form.labourer_name.trim(),
          week_end: addDaysISO(form.week_start, 6),
        });
        toast.success('Salary payment recorded.');
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not save salary payment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete.payment) return;
    setDeleting(true);
    try {
      await deleteSalaryPayment(confirmDelete.payment.id);
      toast.success('Salary payment deleted.');
      setConfirmDelete({ open: false, payment: null });
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Failed to delete payment.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportPDF = () => {
    exportTableToPDF({
      title: 'Cardamom Estate - Salary Payment History',
      subtitle: `Total Payments: ${filteredPayments.length}`,
      columns: ['Week', 'Date', 'Labour Name', 'Method', 'Amount', 'Notes'],
      rows: filteredPayments.map((p) => [
        p.week_start ? `${formatDisplayDate(p.week_start)} – ${formatDisplayDate(p.week_end)}` : '-',
        formatDisplayDate(p.payment_date),
        p.labourer_name || p.labourers?.name || '-',
        p.payment_method,
        formatCurrencyPDF(p.amount),
        p.notes || '-',
      ]),
      filename: `salary-payments-${toISODate()}.pdf`,
    });
    toast.success('Salary payments PDF downloaded.');
  };

  const handleExportExcel = () => {
    exportRowsToExcel({
      sheetName: 'Salary Payments',
      rows: filteredPayments.map((p) => ({
        Week: p.week_start ? `${formatDisplayDate(p.week_start)} – ${formatDisplayDate(p.week_end)}` : '',
        Date: formatDisplayDate(p.payment_date),
        'Labour Name': p.labourer_name || p.labourers?.name || '',
        'Payment Method': p.payment_method,
        'Amount (INR)': Number(p.amount),
        Notes: p.notes || '',
      })),
      filename: `salary-payments-${toISODate()}.xlsx`,
    });
    toast.success('Salary payments Excel downloaded.');
  };

  const selectedFormLedger = labourerLedgers.find((person) =>
    form.labourer_id
      ? person.id === form.labourer_id
      : person.manualKey && person.name.trim().toLowerCase() === form.labourer_name.trim().toLowerCase()
  );

  const getWeekLedger = (labourerId, weekStart, excludingPaymentId = null, labourerName = '') => {
    const week = getSundayToSaturdayWeek(weekStart);
    const matchesPerson = (row) => labourerId
      ? row.labourer_id === labourerId
      : !row.labourer_id && (row.labourer_name || row.labourers?.name || '').trim().toLowerCase() === labourerName.trim().toLowerCase();
    const earned = attendance
      .filter((row) => matchesPerson(row) && row.attendance_date >= week.startDate && row.attendance_date <= week.endDate)
      .reduce((sum, row) => sum + Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot)), 0);
    const weekAdvances = advances
      .filter((row) => matchesPerson(row) && row.advance_date >= week.startDate && row.advance_date <= week.endDate)
      .reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const weekPaid = payments
      .filter((row) =>
        matchesPerson(row) &&
        row.id !== excludingPaymentId &&
        (row.week_start || getSundayToSaturdayWeek(row.payment_date).startDate) === week.startDate
      )
      .reduce((sum, row) => sum + Number(row.amount || 0), 0);
    return {
      week,
      earned: roundCurrency(earned),
      advances: roundCurrency(weekAdvances),
      paid: roundCurrency(weekPaid),
      remaining: roundCurrency(earned - weekAdvances - weekPaid),
    };
  };

  const selectedWeekLedger = form.labourer_name && form.week_start
    ? getWeekLedger(form.labourer_id, form.week_start, editingPayment?.id, form.labourer_name)
    : null;

  const downloadReceipt = (payment) => {
    const period = payment.week_start
      ? getSundayToSaturdayWeek(payment.week_start)
      : getSundayToSaturdayWeek(payment.payment_date);
    const ledger = getWeekLedger(payment.labourer_id, period.startDate, payment.id, payment.labourer_name || payment.labourers?.name || '');
    exportSalaryPaymentReceiptPDF({
      payment,
      labourerName: payment.labourers?.name || payment.labourer_name || 'Labourer',
      week: period,
      earned: ledger.earned,
      advances: ledger.advances,
      previouslyPaid: ledger.paid,
      remaining: roundCurrency(ledger.remaining - Number(payment.amount || 0)),
    });
    toast.success('Payment receipt downloaded.');
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>Salary &amp; Payment Management</h2>
          <p>
            Record salary payouts and track remaining balances (advances &amp; absent days
            automatically accounted)
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportPDF}
            disabled={filteredPayments.length === 0}
          >
            <Download size={15} />
            PDF
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportExcel}
            disabled={filteredPayments.length === 0}
          >
            <FileSpreadsheet size={15} />
            Excel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openNewPayment()}
          >
            <Plus size={16} />
            Record Salary Payment
          </button>
        </div>
      </div>

      {/* Payroll Totals */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Earned (All Time)</div>
            <div className="stat-value">{formatCurrency(totals.earned)}</div>
            <div className="stat-sub">Absent days counted as ₹0</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Advances Deducted</div>
            <div className="stat-value">{formatCurrency(totals.advances)}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Salary Paid</div>
            <div className="stat-value">{formatCurrency(totals.paid)}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Remaining Pending Salary</div>
            <div className="stat-value" style={{ color: 'var(--green-800)' }}>
              {formatCurrency(totals.pending)}
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading salary ledger and payment history..." />
      ) : (
        <>
          {/* Per-Labourer Remaining Salary Ledger */}
          <div className="card" style={{ marginBottom: 22 }}>
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  <Wallet size={18} color="var(--green-700)" />
                  Labourer Salary Balances
                </h3>
                <p className="card-subtitle">
                  Remaining Salary = Total Earned − Total Advances − Total Paid
                </p>
              </div>
            </div>
            {labourerLedgers.length === 0 ? (
              <div className="empty-state">
                <h3>No salary records yet</h3>
                <p>Record attendance to calculate a labour balance.</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Labour Name</th>
                      <th className="text-right">Present / Half</th>
                      <th className="text-right">Total Earned</th>
                      <th className="text-right">Advances</th>
                      <th className="text-right">Paid</th>
                      <th className="text-right">Remaining Salary</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {labourerLedgers.map((l) => (
                      <tr key={l.id}>
                        <td>{l.id ? <Link to={`/labourers/${l.id}`} className="link-primary">{l.name}</Link> : l.name}</td>
                        <td className="text-right">
                          {l.present} P / {l.halfDay} HD
                        </td>
                        <td className="text-right">{formatCurrency(l.totalEarned)}</td>
                        <td className="text-right" style={{ color: '#b45309' }}>
                          {formatCurrency(l.totalAdvances)}
                        </td>
                        <td className="text-right">{formatCurrency(l.totalPaid)}</td>
                        <td className="text-right">
                          <strong
                            style={{
                              color:
                                l.remainingSalary > 0
                                  ? 'var(--green-800)'
                                  : l.remainingSalary < 0
                                  ? '#dc2626'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            {formatCurrency(l.remainingSalary)}
                          </strong>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-sm btn-soft"
                            onClick={() => openNewPayment(l.id || l.name)}
                          >
                            Pay Salary
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Payment History Table */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Salary Payment History</h3>
                <p className="card-subtitle">
                  {filteredPayments.length} recorded payment transactions
                </p>
              </div>
            </div>
            <div className="filter-bar">
              <div className="search-input-wrap">
                <Search size={16} />
                <input
                  type="text"
                  className="form-control"
                  placeholder="Search by labourer or notes..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="form-control"
                style={{ width: 'auto', minWidth: 180 }}
                value={labourerFilter}
                onChange={(e) => setLabourerFilter(e.target.value)}
              >
                <option value="All">All Labourers</option>
                {labourers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                title="From Date"
              />
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                title="To Date"
              />
            </div>

            {filteredPayments.length === 0 ? (
              <div className="empty-state">
                <h3>No salary payments found</h3>
                <p>Click &ldquo;Record Salary Payment&rdquo; to log a salary payout.</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Week (Sun–Sat)</th>
                      <th>Payment Date</th>
                      <th>Labourer</th>
                      <th>Method</th>
                      <th className="text-right">Amount</th>
                      <th>Notes</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPayments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.week_start ? `${formatDisplayDate(p.week_start)} – ${formatDisplayDate(p.week_end)}` : '—'}</td>
                        <td>{formatDisplayDate(p.payment_date)}</td>
                        <td>{p.labourer_id
                          ? <Link to={`/labourers/${p.labourer_id}`} className="link-primary">{p.labourer_name || p.labourers?.name || 'Labourer'}</Link>
                          : (p.labourer_name || 'Labourer')}</td>
                        <td>
                          <PaymentMethodBadge method={p.payment_method} />
                        </td>
                        <td className="text-right">
                          <strong>{formatCurrency(p.amount)}</strong>
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>{p.notes || '-'}</td>
                        <td className="text-right">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => downloadReceipt(p)}
                              title="Download individual payment receipt"
                            >
                              <FileText size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => openEditPayment(p)}
                              title="Edit Payment"
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => setConfirmDelete({ open: true, payment: p })}
                              title="Delete Payment"
                            >
                              <Trash2 size={15} color="#dc2626" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4} className="text-right">
                        Total Displayed Payments
                      </td>
                      <td className="text-right">
                        {formatCurrency(
                          filteredPayments.reduce(
                            (s, p) => s + Number(p.amount || 0),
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

      {/* Record / Edit Payment Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPayment ? 'Edit Salary Payment' : 'Record Salary Payment'}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="salary-payment-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : editingPayment ? 'Update Payment' : 'Save Payment'}
            </button>
          </>
        }
      >
        <form id="salary-payment-form" onSubmit={handleSave} className="form-grid">
          <div className="form-group full-width">
            <label className="form-label">
              Labour Name <span className="required">*</span>
            </label>
            <input
              className="form-control"
              list="salary-labour-suggestions"
              value={form.labourer_name}
              onChange={(e) => {
                const name = e.target.value;
                const linkedLabourer = labourers.find((item) => item.id === form.labourer_id);
                const nextId = linkedLabourer?.name.trim().toLowerCase() === name.trim().toLowerCase() ||
                  name.trim().toLowerCase() === form.labourer_name.trim().toLowerCase()
                  ? linkedLabourer?.id || form.labourer_id
                  : '';
                const weeklyLedger = getWeekLedger(nextId, form.week_start, editingPayment?.id, name);
                setForm({
                  ...form,
                  labourer_id: nextId,
                  labourer_name: name,
                  amount: !editingPayment && weeklyLedger.remaining > 0 ? String(weeklyLedger.remaining) : form.amount,
                });
              }}
              required
              autoComplete="off"
            />
            <datalist id="salary-labour-suggestions">
              {[...new Set([
                ...labourers.map((item) => item.name),
                ...attendance.map((item) => item.labourer_name || item.labourers?.name),
                ...advances.map((item) => item.labourer_name || item.labourers?.name),
              ].filter(Boolean))].map((name) => <option key={name} value={name} />)}
            </datalist>
            <label className="form-label" style={{ marginTop: 10 }}>Link to labour profile (optional)</label>
            <select className="form-control" value={form.labourer_id} onChange={(event) => {
              const profile = labourers.find((item) => item.id === event.target.value);
              const weeklyLedger = profile
                ? getWeekLedger(profile.id, form.week_start, editingPayment?.id, profile.name)
                : null;
              setForm({
                ...form,
                labourer_id: profile?.id || '',
                labourer_name: profile?.name || form.labourer_name,
                amount: !editingPayment && weeklyLedger?.remaining > 0
                  ? String(weeklyLedger.remaining)
                  : form.amount,
              });
            }}>
              <option value="">Keep as manually entered name</option>
              {labourers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            {selectedFormLedger && (
              <span className="form-hint">
                Earned: {formatCurrency(selectedFormLedger.totalEarned)} | Advances:{' '}
                {formatCurrency(selectedFormLedger.totalAdvances)} | Paid:{' '}
                {formatCurrency(selectedFormLedger.totalPaid)} |{' '}
                <strong>
                  Remaining: {formatCurrency(selectedFormLedger.remainingSalary)}
                </strong>
              </span>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">Salary Week (Sunday)</label>
            <input
              type="date"
              className="form-control"
              value={form.week_start}
              onChange={(event) => {
                const week = getSundayToSaturdayWeek(event.target.value);
                const next = {
                  ...form,
                  week_start: week.startDate,
                  week_end: week.endDate,
                };
                const weeklyLedger = getWeekLedger(form.labourer_id, week.startDate, editingPayment?.id, form.labourer_name);
                setForm({
                  ...next,
                  amount: editingPayment ? form.amount : String(Math.max(0, weeklyLedger.remaining)),
                });
              }}
            />
            <span className="form-hint">
              Sunday {formatDisplayDate(form.week_start)} to Saturday {formatDisplayDate(form.week_end)}
            </span>
          </div>

          <div className="form-group">
            <label className="form-label">Remaining after this payment</label>
            <div className="form-control" aria-live="polite">
              {formatCurrency((selectedWeekLedger?.remaining || 0) - Number(form.amount || 0))}
            </div>
            {selectedWeekLedger && (
              <span className="form-hint">
                Earned {formatCurrency(selectedWeekLedger.earned)} − advances {formatCurrency(selectedWeekLedger.advances)} − previously paid {formatCurrency(selectedWeekLedger.paid)}
              </span>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">
              Payment Amount (₹) <span className="required">*</span>
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              className="form-control"
              placeholder="e.g. 3500"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">
              Payment Date <span className="required">*</span>
            </label>
            <input
              type="date"
              className="form-control"
              value={form.payment_date}
              onChange={(e) => setForm({ ...form, payment_date: e.target.value })}
              required
            />
          </div>

          <div className="form-group full-width">
            <label className="form-label">
              Payment Method <span className="required">*</span>
            </label>
            <select
              className="form-control"
              value={form.payment_method}
              onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group full-width">
            <label className="form-label">Notes</label>
            <textarea
              className="form-control"
              placeholder="e.g. Weekly settlement for Nov week 4"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmDelete.open}
        onClose={() => setConfirmDelete({ open: false, payment: null })}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Salary Payment"
        confirmLabel="Delete"
        message={`Delete salary payment of ${formatCurrency(confirmDelete.payment?.amount)} for ${confirmDelete.payment?.labourers?.name}?`}
      />
    </div>
  );
}
