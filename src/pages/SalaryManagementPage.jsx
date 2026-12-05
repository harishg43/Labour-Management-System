import { t as translateUI } from '../utils/i18n';
import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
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
  uploadSalaryPaymentScreenshot,
  createSalaryPaymentScreenshotUrl,
  removeSalaryPaymentScreenshot,
} from '../services/api';
import { useToast } from '../contexts/ToastContext';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import { PaymentMethodBadge } from '../components/StatusBadge';
import { formatCurrency, formatCurrencyPDF } from '../utils/formatters';
import { addDaysISO, formatDisplayDate, getSundayToSaturdayWeek, toISODate } from '../utils/dateUtils';
import {
  SALARY_PAYMENT_METHODS,
  PAYMENT_DONE_BY_OPTIONS,
  calculateLabourSalaryLedger,
  calculateAttendanceSalary,
  getSalaryPaymentAmountError,
  roundCurrency,
} from '../utils/calculations';
import { useAuth } from '../contexts/AuthContext';
import { canAccess } from '../utils/permissions';
import { exportTableToPDF, exportRowsToExcel, exportSalaryPaymentReceiptPDF } from '../utils/exportReports';

const PAYMENT_SCREENSHOT_MAX_SIZE = 5 * 1024 * 1024;
const PAYMENT_SCREENSHOT_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const PAYMENT_SCREENSHOT_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'];

export default function SalaryManagementPage() {
  const { profile } = useAuth();
  const canAdd = canAccess(profile, 'payments', 'add');
  const canEdit = canAccess(profile, 'payments', 'edit');
  const canDelete = canAccess(profile, 'payments', 'delete');
  const reportAccess = canAccess(profile, 'reports');
  const paymentAccess = canAccess(profile, 'payments') || reportAccess;
  const canViewLabourers = canAccess(profile, 'labourers') || paymentAccess;
  const canViewAttendance = canAccess(profile, 'attendance') || paymentAccess;
  const canViewAdvances = canAccess(profile, 'advances') || paymentAccess;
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
    payment_done_by: 'Me',
    other_person_name: '',
    week_start: getSundayToSaturdayWeek(toISODate()).startDate,
    week_end: getSundayToSaturdayWeek(toISODate()).endDate,
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const savingRef = useRef(false);
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState('');
  const [existingScreenshotPath, setExistingScreenshotPath] = useState('');
  const [removeExistingScreenshot, setRemoveExistingScreenshot] = useState(false);
  const [uploadingScreenshot, setUploadingScreenshot] = useState(false);
  const [screenshotDialog, setScreenshotDialog] = useState(null);
  const [viewingScreenshotId, setViewingScreenshotId] = useState(null);
  const screenshotInputRef = useRef(null);

  const [confirmDelete, setConfirmDelete] = useState({ open: false, payment: null });
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [labs, att, pays, advs] = await Promise.all([
        canViewLabourers ? fetchLabourers() : Promise.resolve([]),
        canViewAttendance ? fetchAllAttendance() : Promise.resolve([]),
        fetchSalaryPayments(),
        canViewAdvances ? fetchLabourAdvances() : Promise.resolve([]),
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
  }, [canViewAdvances, canViewAttendance, canViewLabourers, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!screenshotPreviewUrl) return undefined;
    return () => URL.revokeObjectURL(screenshotPreviewUrl);
  }, [screenshotPreviewUrl]);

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

  const openNewPayment = (preselectedLabourerId = '') => {
    const selectedLabourer = labourers.find((item) => item.id === preselectedLabourerId);
    const today = toISODate();
    const week = getSundayToSaturdayWeek(today);
    const ledger = labourerLedgers.find((person) => person.id === selectedLabourer?.id);
    setEditingPayment(null);
    setFormError('');
    setScreenshotFile(null);
    setScreenshotPreviewUrl('');
    setExistingScreenshotPath('');
    setRemoveExistingScreenshot(false);
    if (screenshotInputRef.current) screenshotInputRef.current.value = '';
    setForm({
      labourer_id: selectedLabourer?.id || '',
      labourer_name: selectedLabourer?.name || '',
      amount: ledger?.pendingSalary ? String(ledger.pendingSalary) : '',
      payment_date: today,
      payment_method: 'Cash',
      payment_done_by: 'Me',
      other_person_name: '',
      week_start: week.startDate,
      week_end: week.endDate,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditPayment = (p) => {
    setEditingPayment(p);
    setFormError('');
    setScreenshotFile(null);
    setScreenshotPreviewUrl('');
    setExistingScreenshotPath(p.screenshot_path || '');
    setRemoveExistingScreenshot(false);
    if (screenshotInputRef.current) screenshotInputRef.current.value = '';
    setForm({
      labourer_id: p.labourer_id,
      labourer_name: p.labourer_name || p.labourers?.name || '',
      amount: String(p.amount),
      payment_date: p.payment_date,
      payment_method: p.payment_method,
      payment_done_by: p.payment_done_by || '',
      other_person_name: p.other_person_name || '',
      week_start: p.week_start || getSundayToSaturdayWeek(p.payment_date).startDate,
      week_end: p.week_end || getSundayToSaturdayWeek(p.payment_date).endDate,
      notes: p.notes || '',
    });
    setModalOpen(true);
  };

  const closePaymentModal = () => {
    if (savingRef.current) return;
    setModalOpen(false);
    setScreenshotFile(null);
    setScreenshotPreviewUrl('');
    setRemoveExistingScreenshot(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (savingRef.current) return;

    const registeredLabourer = labourers.find((item) => item.id === form.labourer_id);
    const isLegacyManualEdit = Boolean(editingPayment && !editingPayment.labourer_id);
    if (!registeredLabourer && !isLegacyManualEdit) {
      setFormError('Select a registered labourer.');
      return;
    }
    if (!form.payment_date) {
      setFormError('Select a payment date.');
      return;
    }

    const editingSameLabourer = Boolean(
      editingPayment && (editingPayment.labourer_id || '') === (form.labourer_id || '')
    );
    const availableBalance = roundCurrency(
      (selectedFormLedger?.remainingSalary || 0) +
        (editingSameLabourer ? Number(editingPayment.amount || 0) : 0)
    );
    const amountError = getSalaryPaymentAmountError(form.amount, availableBalance);
    if (amountError) {
      setFormError(amountError);
      return;
    }

    const isUnchangedLegacyMethod = Boolean(
      editingPayment &&
        editingPayment.payment_method === form.payment_method &&
        !SALARY_PAYMENT_METHODS.includes(form.payment_method)
    );
    if (!SALARY_PAYMENT_METHODS.includes(form.payment_method) && !isUnchangedLegacyMethod) {
      setFormError('Choose GPay / Google Pay or Cash.');
      return;
    }
    const isUnchangedLegacyDoneBy = Boolean(
      editingPayment && !editingPayment.payment_done_by && !form.payment_done_by
    );
    if (!PAYMENT_DONE_BY_OPTIONS.includes(form.payment_done_by) && !isUnchangedLegacyDoneBy) {
      setFormError('Select who completed the payment.');
      return;
    }
    if (
      form.payment_done_by === 'Other Person' &&
      !form.other_person_name.trim()
    ) {
      setFormError('Enter the name of the person who completed the payment.');
      return;
    }

    const previousScreenshotPath = editingPayment?.screenshot_path || existingScreenshotPath;
    if (
      form.payment_method === 'GPay' &&
      !screenshotFile &&
      (!previousScreenshotPath || removeExistingScreenshot)
    ) {
      setFormError('Upload a payment screenshot for GPay transactions.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setFormError('');
    let uploadedScreenshotPath = '';
    let paymentSaved = false;
    let screenshotPathToSave = null;
    try {
      if (form.payment_method === 'GPay') {
        if (screenshotFile) {
          setUploadingScreenshot(true);
          uploadedScreenshotPath = await uploadSalaryPaymentScreenshot(screenshotFile);
          setUploadingScreenshot(false);
          screenshotPathToSave = uploadedScreenshotPath;
        } else if (previousScreenshotPath && !removeExistingScreenshot) {
          screenshotPathToSave = previousScreenshotPath;
        }
      }

      const payload = {
        ...form,
        labourer_id: registeredLabourer?.id || null,
        labourer_name: registeredLabourer?.name || form.labourer_name.trim(),
        amount: roundCurrency(Number(form.amount)),
        payment_done_by: form.payment_done_by || null,
        other_person_name:
          form.payment_done_by === 'Other Person' ? form.other_person_name.trim() : null,
        screenshot_path: screenshotPathToSave,
        week_end: addDaysISO(form.week_start, 6),
      };
      if (editingPayment) {
        await updateSalaryPayment(editingPayment.id, payload);
      } else {
        await createSalaryPayment(payload);
      }
      paymentSaved = true;
      setModalOpen(false);
      setScreenshotFile(null);
      setScreenshotPreviewUrl('');
      setRemoveExistingScreenshot(false);
      toast.success(
        `Salary payment of ${formatCurrency(payload.amount)} saved successfully.`
      );
      if (previousScreenshotPath && previousScreenshotPath !== screenshotPathToSave) {
        try {
          await removeSalaryPaymentScreenshot(previousScreenshotPath);
        } catch (cleanupError) {
          toast.error(
            `Payment saved, but the previous screenshot could not be removed: ${cleanupError.message}`
          );
        }
      }
      await loadAll();
    } catch (err) {
      if (uploadedScreenshotPath && !paymentSaved) {
        try {
          await removeSalaryPaymentScreenshot(uploadedScreenshotPath);
        } catch (cleanupError) {
          toast.error(
            `Payment was not saved and the uploaded screenshot could not be removed: ${cleanupError.message}`
          );
        }
      }
      const message = err.message || 'Could not save salary payment.';
      setFormError(message);
      toast.error(message);
    } finally {
      setUploadingScreenshot(false);
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete.payment) return;
    setDeleting(true);
    try {
      await deleteSalaryPayment(confirmDelete.payment.id);
      toast.success('Salary payment deleted.');
      if (confirmDelete.payment.screenshot_path) {
        try {
          await removeSalaryPaymentScreenshot(confirmDelete.payment.screenshot_path);
        } catch (cleanupError) {
          toast.error(
            `Payment deleted, but its screenshot could not be removed: ${cleanupError.message}`
          );
        }
      }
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
      columns: ['Week', 'Date', 'Labour Name', 'Method', 'Amount', 'Payment Done By', 'Other Person', 'Notes'],
      rows: filteredPayments.map((p) => [
        p.week_start ? `${formatDisplayDate(p.week_start)} – ${formatDisplayDate(p.week_end)}` : '-',
        formatDisplayDate(p.payment_date),
        p.labourer_name || p.labourers?.name || '-',
        p.payment_method,
        formatCurrencyPDF(p.amount),
        p.payment_done_by || '-',
        p.other_person_name || '-',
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
        'Payment Done By': p.payment_done_by || '',
        'Other Person Name': p.other_person_name || '',
        Notes: p.notes || '',
      })),
      filename: `salary-payments-${toISODate()}.xlsx`,
    });
    toast.success('Salary payments Excel downloaded.');
  };

  const selectedFormLedger = labourerLedgers.find((person) =>
    form.labourer_id
      ? person.id === form.labourer_id
      : editingPayment &&
        !editingPayment.labourer_id &&
        person.manualKey &&
        person.name.trim().toLowerCase() === form.labourer_name.trim().toLowerCase()
  );
  const isUnchangedLegacyDoneBy = Boolean(
    editingPayment && !editingPayment.payment_done_by && !form.payment_done_by
  );

  const paymentAvailableBalance = roundCurrency(
    Math.max(
      0,
      (selectedFormLedger?.remainingSalary || 0) +
      (editingPayment && (editingPayment.labourer_id || '') === (form.labourer_id || '')
        ? Number(editingPayment.amount || 0)
        : 0)
    )
  );
  const selectedPreviouslyPaid = roundCurrency(
    Math.max(
      0,
      (selectedFormLedger?.totalPaid || 0) -
        (editingPayment && (editingPayment.labourer_id || '') === (form.labourer_id || '')
          ? Number(editingPayment.amount || 0)
          : 0)
    )
  );
  const paymentRemainingBalance = roundCurrency(
    paymentAvailableBalance - (Number(form.amount) || 0)
  );
  const hasScreenshotForPayment = Boolean(
    screenshotFile || (existingScreenshotPath && !removeExistingScreenshot)
  );

  const updateFormField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setFormError('');
  };

  const handleScreenshotSelection = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const extension = file.name.split('.').pop()?.toLowerCase();
    if (
      !PAYMENT_SCREENSHOT_MIME_TYPES.includes(file.type) ||
      !PAYMENT_SCREENSHOT_EXTENSIONS.includes(extension)
    ) {
      setFormError('Choose a PNG, JPG, JPEG, or WEBP payment screenshot.');
      event.target.value = '';
      return;
    }
    if (file.size > PAYMENT_SCREENSHOT_MAX_SIZE) {
      setFormError('The payment screenshot must be 5 MB or smaller.');
      event.target.value = '';
      return;
    }

    setScreenshotFile(file);
    setScreenshotPreviewUrl(URL.createObjectURL(file));
    setRemoveExistingScreenshot(false);
    setFormError('');
  };

  const handleRemoveSelectedScreenshot = () => {
    setScreenshotFile(null);
    setScreenshotPreviewUrl('');
    if (screenshotInputRef.current) screenshotInputRef.current.value = '';
    setFormError('');
  };

  const handleViewScreenshot = async (payment) => {
    setViewingScreenshotId(payment.id);
    try {
      const signedUrl = await createSalaryPaymentScreenshotUrl(payment.screenshot_path);
      setScreenshotDialog({
        url: signedUrl,
        labourerName: payment.labourer_name || payment.labourers?.name || 'Labourer',
      });
    } catch (err) {
      toast.error(err.message || 'Could not open the payment screenshot.');
    } finally {
      setViewingScreenshotId(null);
    }
  };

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
          <h2>{translateUI("Salary & Payment Management")}</h2>
          <p>{translateUI("Record salary payouts and track remaining balances (advances & absent days automatically accounted)")}</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportPDF}
            disabled={filteredPayments.length === 0}
          >
            <Download size={15} />{translateUI("PDF")}</button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportExcel}
            disabled={filteredPayments.length === 0}
          >
            <FileSpreadsheet size={15} />{translateUI("Excel")}</button>
          {canAdd && <button
            type="button"
            className="btn btn-primary"
            onClick={() => openNewPayment()}
            disabled={loading || labourers.length === 0}
          >
            <Plus size={16} />{translateUI("Add Payment")}</button>
          }
        </div>
      </div>

      {/* Payroll Totals */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Earned (All Time)")}</div>
            <div className="stat-value">{formatCurrency(totals.earned)}</div>
            <div className="stat-sub">{translateUI("Absent days counted as ₹0")}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Advances Deducted")}</div>
            <div className="stat-value">{formatCurrency(totals.advances)}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Salary Paid")}</div>
            <div className="stat-value">{formatCurrency(totals.paid)}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Remaining Pending Salary")}</div>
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
                  <Wallet size={18} color="var(--green-700)" />{translateUI("Labourer Salary Balances")}</h3>
                <p className="card-subtitle">{translateUI("Remaining Salary = Total Earned − Total Advances − Total Paid")}</p>
              </div>
            </div>
            {labourerLedgers.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No salary records yet")}</h3>
                <p>{translateUI("Record attendance to calculate a labour balance.")}</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Labour Name")}</th>
                      <th className="text-right">{translateUI("Present / Half")}</th>
                      <th className="text-right">{translateUI("Total Earned")}</th>
                      <th className="text-right">{translateUI("Advances")}</th>
                      <th className="text-right">{translateUI("Paid")}</th>
                      <th className="text-right">{translateUI("Remaining Salary")}</th>
                      <th className="text-right">{translateUI("Action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {labourerLedgers.map((l) => (
                      <tr key={l.id}>
                        <td>{l.id ? <Link to={`/labourers/${l.id}`} className="link-primary">{l.name}</Link> : l.name}</td>
                        <td className="text-right">
                          {l.present}{translateUI(" P / ")}{l.halfDay}{translateUI("HD")}</td>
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
                            onClick={() => openNewPayment(l.id)}
                            disabled={!l.id || l.pendingSalary <= 0}
                          >{translateUI("Pay Salary")}</button>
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
                <h3 className="card-title">{translateUI("Salary Payment History")}</h3>
                <p className="card-subtitle">{filteredPayments.length}{translateUI(" recorded payment transactions")}</p>
              </div>
            </div>
            <div className="filter-bar">
              <div className="search-input-wrap">
                <Search size={16} />
                <input
                  type="text"
                  className="form-control"
                  placeholder={translateUI("Search by labourer or notes...")}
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
                <option value="All">{translateUI("All Labourers")}</option>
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
                title={translateUI("From Date")}
              />
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                title={translateUI("To Date")}
              />
            </div>

            {filteredPayments.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No salary payments found")}</h3>
                <p>{translateUI("Click “Add Payment” to log a salary payout.")}</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Week (Sun–Sat)")}</th>
                      <th>{translateUI("Payment Date")}</th>
                      <th>{translateUI("Labourer")}</th>
                      <th>{translateUI("Method")}</th>
                      <th className="text-right">{translateUI("Amount")}</th>
                      <th>{translateUI("Payment Done By")}</th>
                      <th>{translateUI("Other Person Name")}</th>
                      <th>{translateUI("Notes")}</th>
                      <th>{translateUI("Screenshot")}</th>
                      <th className="text-right">{translateUI("Actions")}</th>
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
                        <td>{p.payment_done_by || '—'}</td>
                        <td>{p.payment_done_by === 'Other Person' ? p.other_person_name || '—' : '—'}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{p.notes || '-'}</td>
                        <td>
                          {p.payment_method === 'GPay' && p.screenshot_path ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-soft"
                              onClick={() => handleViewScreenshot(p)}
                              disabled={viewingScreenshotId === p.id}
                            >
                              {viewingScreenshotId === p.id ? translateUI("Loading...") : translateUI("View Screenshot")}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="text-right">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => downloadReceipt(p)}
                              title={translateUI("Download individual payment receipt")}
                            >
                              <FileText size={15} />
                            </button>
                            {canEdit && <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => openEditPayment(p)}
                              title={translateUI("Edit Payment")}
                            >
                              <Edit2 size={15} />
                            </button>}
                            {canDelete && <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => setConfirmDelete({ open: true, payment: p })}
                              title={translateUI("Delete Payment")}
                            >
                              <Trash2 size={15} color="#dc2626" />
                            </button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4} className="text-right">{translateUI("Total Displayed Payments")}</td>
                      <td className="text-right">
                        {formatCurrency(
                          filteredPayments.reduce(
                            (s, p) => s + Number(p.amount || 0),
                            0
                          )
                        )}
                      </td>
                      <td colSpan={5} />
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
        onClose={closePaymentModal}
        title={editingPayment ? translateUI('Edit Salary Payment') : translateUI('Add Payment')}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={closePaymentModal}
              disabled={saving}
            >{translateUI("Cancel")}</button>
            <button
              type="submit"
              form="salary-payment-form"
              className="btn btn-primary"
              disabled={saving || (!labourers.length && !editingPayment)}
            >
              {saving
                ? uploadingScreenshot
                  ? 'Uploading screenshot...'
                  : 'Saving...'
                : editingPayment
                ? 'Update Payment'
                : 'Save Payment'}
            </button>
          </>
        }
      >
        <form id="salary-payment-form" onSubmit={handleSave} className="form-grid">
          <div className="form-group full-width">
            <label className="form-label">{translateUI("Labour Name")}<span className="required">{translateUI("*")}</span>
            </label>
            <select
              className="form-control"
              value={form.labourer_id || ''}
              onChange={(event) => {
                const labourer = labourers.find((item) => item.id === event.target.value);
                const ledger = labourerLedgers.find((person) => person.id === labourer?.id);
                setForm({
                  ...form,
                  labourer_id: labourer?.id || '',
                  labourer_name: labourer?.name || (editingPayment?.labourer_id ? '' : form.labourer_name),
                  amount: editingPayment
                    ? form.amount
                    : ledger?.pendingSalary
                    ? String(ledger.pendingSalary)
                    : '',
                });
                setFormError('');
              }}
              required={!editingPayment}
              disabled={Boolean(editingPayment && !editingPayment.labourer_id)}
            >
              <option value="">
                {editingPayment && !editingPayment.labourer_id
                  ? `${form.labourer_name} (historical manual entry)`
                  : 'Select a registered labourer'}
              </option>
              {labourers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}{translateUI(" (")}{item.labour_code}{translateUI(")")}</option>
              ))}
            </select>
            {selectedFormLedger && (
              <span className="form-hint">{translateUI("Pending salary:")}<strong>{formatCurrency(selectedFormLedger.pendingSalary)}</strong>
              </span>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Payment Amount (₹)")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              max={paymentAvailableBalance}
              className="form-control"
              placeholder={translateUI("e.g. 3500")}
              value={form.amount}
              onChange={(e) => updateFormField('amount', e.target.value)}
              required
            />
            <span className="form-hint">{translateUI("Outstanding:")}{formatCurrency(paymentAvailableBalance)}
            </span>
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Payment Date")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              type="date"
              className="form-control"
              value={form.payment_date}
              onChange={(e) => {
                const date = e.target.value;
                const week = getSundayToSaturdayWeek(date);
                setForm({
                  ...form,
                  payment_date: date,
                  week_start: week.startDate,
                  week_end: week.endDate,
                });
                setFormError('');
              }}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Payment Method")}<span className="required">{translateUI("*")}</span>
            </label>
            <select
              className="form-control"
              value={form.payment_method}
              onChange={(e) => updateFormField('payment_method', e.target.value)}
              required
            >
              {editingPayment &&
                !SALARY_PAYMENT_METHODS.includes(form.payment_method) && (
                  <option value={form.payment_method}>
                    {form.payment_method}{translateUI("(historical)")}</option>
                )}
              {SALARY_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m === 'GPay' ? 'GPay / Google Pay' : m}
                </option>
              ))}
            </select>
          </div>

          {form.payment_method === 'GPay' && (
            <div className="form-group full-width">
              <label className="form-label">{translateUI("Upload Payment Screenshot")}<span className="required">{translateUI("*")}</span>
              </label>
              <input
                ref={screenshotInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                className="form-control"
                onChange={handleScreenshotSelection}
                disabled={saving}
                required={!hasScreenshotForPayment}
              />
              <span className="form-hint">{translateUI("PNG, JPG, JPEG, or WEBP; maximum file size 5 MB.")}</span>
              {screenshotPreviewUrl && (
                <div style={{ marginTop: 10 }}>
                  <img
                    src={screenshotPreviewUrl}
                    alt="Selected payment screenshot preview"
                    style={{
                      display: 'block',
                      width: '100%',
                      maxHeight: 260,
                      objectFit: 'contain',
                      borderRadius: 8,
                      border: '1px solid var(--border-color)',
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    style={{ marginTop: 8 }}
                    onClick={handleRemoveSelectedScreenshot}
                    disabled={saving}
                  >{translateUI("Remove selected screenshot")}</button>
                </div>
              )}
              {!screenshotPreviewUrl &&
                existingScreenshotPath &&
                !removeExistingScreenshot && (
                  <div className="row-actions" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      disabled={viewingScreenshotId === 'current-payment'}
                      onClick={() =>
                        handleViewScreenshot({
                          id: 'current-payment',
                          screenshot_path: existingScreenshotPath,
                          labourer_name: form.labourer_name,
                        })
                      }
                    >
                      {viewingScreenshotId === 'current-payment'
                        ? translateUI("Loading...")
                        : translateUI("View current screenshot")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => {
                        setRemoveExistingScreenshot(true);
                        setFormError('');
                      }}
                      disabled={saving}
                    >{translateUI("Remove current screenshot")}</button>
                  </div>
                )}
              {removeExistingScreenshot && !screenshotFile && (
                <span className="form-hint" role="status">{translateUI("Current screenshot will be removed. Upload a replacement for GPay.")}</span>
              )}
            </div>
          )}

          <div className="form-group">
            <label className="form-label">{translateUI("Payment Done By")}<span className="required">{translateUI("*")}</span>
            </label>
            <select
              className="form-control"
              value={form.payment_done_by}
              onChange={(e) => {
                setForm({
                  ...form,
                  payment_done_by: e.target.value,
                  other_person_name: e.target.value === 'Other Person' ? form.other_person_name : '',
                });
                setFormError('');
              }}
              required={!isUnchangedLegacyDoneBy}
            >
              {isUnchangedLegacyDoneBy && <option value="">{translateUI("Not recorded (historical)")}</option>}
              {PAYMENT_DONE_BY_OPTIONS.map((person) => (
                <option key={person} value={person}>{person}</option>
              ))}
            </select>
          </div>

          {form.payment_done_by === 'Other Person' && (
            <div className="form-group full-width">
              <label className="form-label">{translateUI("Person Name")}<span className="required">{translateUI("*")}</span>
              </label>
              <input
                type="text"
                className="form-control"
                value={form.other_person_name}
                onChange={(e) => updateFormField('other_person_name', e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group full-width">
            <label className="form-label">{translateUI("Notes")}</label>
            <textarea
              className="form-control"
              placeholder={translateUI("e.g. Weekly settlement for Nov week 4")}
              value={form.notes}
              onChange={(e) => updateFormField('notes', e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <div className="card" style={{ padding: 14, background: 'var(--bg-muted)' }}>
              <div className="form-grid">
                <div>
                  <span className="form-hint">{translateUI("Total earned salary")}</span>
                  <strong style={{ display: 'block' }}>
                    {formatCurrency(selectedFormLedger?.totalEarned || 0)}
                  </strong>
                </div>
                <div>
                  <span className="form-hint">{translateUI("Advances deducted")}</span>
                  <strong style={{ display: 'block' }}>
                    {formatCurrency(selectedFormLedger?.totalAdvances || 0)}
                  </strong>
                </div>
                <div>
                  <span className="form-hint">{translateUI("Previously paid")}</span>
                  <strong style={{ display: 'block' }}>
                    {formatCurrency(selectedPreviouslyPaid)}
                  </strong>
                </div>
                <div>
                  <span className="form-hint">{translateUI("Current payment")}</span>
                  <strong style={{ display: 'block' }}>
                    {formatCurrency(Number(form.amount) || 0)}
                  </strong>
                </div>
                <div>
                  <span className="form-hint">{translateUI("Remaining after payment")}</span>
                  <strong style={{ display: 'block' }}>
                    {formatCurrency(paymentRemainingBalance)}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {formError && (
            <p className="form-group full-width" role="alert" style={{ color: '#b91c1c', margin: 0 }}>
              {formError}
            </p>
          )}
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(screenshotDialog)}
        onClose={() => setScreenshotDialog(null)}
        title={`Payment Screenshot — ${screenshotDialog?.labourerName || ''}`}
        size="lg"
      >
        {screenshotDialog && (
          <div>
            <img
              src={screenshotDialog.url}
              alt={`Payment screenshot for ${screenshotDialog.labourerName}`}
              style={{
                display: 'block',
                width: '100%',
                maxHeight: '70vh',
                objectFit: 'contain',
              }}
            />
            <a
              className="btn btn-secondary"
              href={screenshotDialog.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ marginTop: 12 }}
            >{translateUI("Open full size")}</a>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={confirmDelete.open}
        onClose={() => setConfirmDelete({ open: false, payment: null })}
        onConfirm={handleDelete}
        loading={deleting}
        title={translateUI("Delete Salary Payment")}
        confirmLabel="Delete"
        message={`Delete salary payment of ${formatCurrency(confirmDelete.payment?.amount)} for ${confirmDelete.payment?.labourers?.name}?`}
      />
    </div>
  );
}
