import { t as translateUI } from '../utils/i18n';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  HandCoins,
  Plus,
  Search,
  Edit2,
  Trash2,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import {
  fetchLabourers,
  fetchLabourAdvances,
  createLabourAdvance,
  updateLabourAdvance,
  deleteLabourAdvance,
  fetchLands,
} from '../services/api';
import { useToast } from '../contexts/ToastContext';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';
import { PaymentMethodBadge } from '../components/StatusBadge';
import { formatCurrency, formatCurrencyPDF } from '../utils/formatters';
import { formatDisplayDate, toISODate } from '../utils/dateUtils';
import { PAYMENT_METHODS, roundCurrency } from '../utils/calculations';
import { exportTableToPDF, exportRowsToExcel } from '../utils/exportReports';
import { useAuth } from '../contexts/AuthContext';
import { canAccess } from '../utils/permissions';

export default function AdvanceManagementPage() {
  const { profile } = useAuth();
  const canAdd = canAccess(profile, 'advances', 'add');
  const canEdit = canAccess(profile, 'advances', 'edit');
  const canDelete = canAccess(profile, 'advances', 'delete');
  const canViewLabourers = canAccess(profile, 'labourers') || canAccess(profile, 'reports');
  const canViewLands = canAccess(profile, 'lands') || canAccess(profile, 'reports');
  const toast = useToast();
  const [labourers, setLabourers] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [lands, setLands] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [labourerFilter, setLabourerFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAdvance, setEditingAdvance] = useState(null);
  const [form, setForm] = useState({
    labourer_id: '',
    labourer_name: '',
    amount: '',
    advance_date: toISODate(),
    land_id: '',
    land_name: '',
    payment_method: 'Cash',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState({ open: false, advance: null });
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [labs, advs, landRows] = await Promise.all([
        canViewLabourers ? fetchLabourers() : Promise.resolve([]),
        fetchLabourAdvances(),
        canViewLands ? fetchLands() : Promise.resolve([]),
      ]);
      setLabourers(labs);
      setAdvances(advs);
      setLands(landRows);
    } catch (err) {
      toast.error(err.message || 'Failed to load advances.');
    } finally {
      setLoading(false);
    }
  }, [canViewLabourers, canViewLands, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredAdvances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return advances.filter((a) => {
      const name = (a.labourer_name || a.labourers?.name || '').toLowerCase();
      const notes = (a.notes || '').toLowerCase();
      const matchesSearch = !q || name.includes(q) || notes.includes(q);
      const matchesLab = labourerFilter === 'All' || a.labourer_id === labourerFilter;
      const matchesFrom = !dateFrom || a.advance_date >= dateFrom;
      const matchesTo = !dateTo || a.advance_date <= dateTo;
      return matchesSearch && matchesLab && matchesFrom && matchesTo;
    });
  }, [advances, search, labourerFilter, dateFrom, dateTo]);

  const stats = useMemo(() => {
    const totalAll = roundCurrency(
      advances.reduce((s, a) => s + Number(a.amount || 0), 0)
    );
    const currentMonthPrefix = toISODate().slice(0, 7);
    const thisMonth = roundCurrency(
      advances
        .filter((a) => (a.advance_date || '').startsWith(currentMonthPrefix))
        .reduce((s, a) => s + Number(a.amount || 0), 0)
    );
    const uniqueLabourers = new Set(advances.map((a) =>
      a.labourer_id || (a.labourer_name || '').trim().toLowerCase()
    )).size;
    return { totalAll, thisMonth, uniqueLabourers };
  }, [advances]);

  const openAddModal = () => {
    setEditingAdvance(null);
    setForm({
      labourer_id: '',
      labourer_name: '',
      amount: '',
      advance_date: toISODate(),
      land_id: '',
      land_name: '',
      payment_method: 'Cash',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (adv) => {
    setEditingAdvance(adv);
    setForm({
      labourer_id: adv.labourer_id,
      labourer_name: adv.labourer_name || adv.labourers?.name || '',
      amount: String(adv.amount),
      advance_date: adv.advance_date,
      land_id: adv.land_id || '',
      land_name: adv.land_name || '',
      payment_method: adv.payment_method,
      notes: adv.notes || '',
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
      toast.error('Please enter an advance amount greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const linkedLand = lands.find(
        (item) => item.name.trim().toLowerCase() === form.land_name.trim().toLowerCase()
      );
      const payload = {
        ...form,
        labourer_id: form.labourer_id || null,
        labourer_name: form.labourer_name.trim(),
        land_id: linkedLand?.id || form.land_id || null,
        land_name: form.land_name.trim(),
      };
      if (editingAdvance) {
        await updateLabourAdvance(editingAdvance.id, payload);
        toast.success('Advance record updated.');
      } else {
        await createLabourAdvance(payload);
        toast.success('Advance recorded and automatically deducted from remaining salary.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Could not save advance record.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete.advance) return;
    setDeleting(true);
    try {
      await deleteLabourAdvance(confirmDelete.advance.id);
      toast.success('Advance record deleted.');
      setConfirmDelete({ open: false, advance: null });
      await loadData();
    } catch (err) {
      toast.error(err.message || 'Could not delete advance.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportPDF = () => {
    exportTableToPDF({
      title: 'Cardamom Estate - Labour Advance History',
      subtitle: `Total Entries: ${filteredAdvances.length}`,
      columns: ['Date', 'Labour Name', 'Land', 'Method', 'Amount', 'Notes'],
      rows: filteredAdvances.map((a) => [
        formatDisplayDate(a.advance_date),
        a.labourer_name || a.labourers?.name || '-',
        a.land_name || '-',
        a.payment_method,
        formatCurrencyPDF(a.amount),
        a.notes || '-',
      ]),
      filename: `labour-advances-${toISODate()}.pdf`,
    });
    toast.success('Advance history PDF downloaded.');
  };

  const handleExportExcel = () => {
    exportRowsToExcel({
      sheetName: 'Labour Advances',
      rows: filteredAdvances.map((a) => ({
        Date: formatDisplayDate(a.advance_date),
        'Labour Name': a.labourer_name || a.labourers?.name || '',
        Land: a.land_name || '',
        'Payment Method': a.payment_method,
        'Amount (INR)': Number(a.amount),
        Notes: a.notes || '',
      })),
      filename: `labour-advances-${toISODate()}.xlsx`,
    });
    toast.success('Advance history Excel downloaded.');
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI("Advance Management")}</h2>
          <p>{translateUI("Record cash, bank, or UPI advances — automatically deducted when calculating remaining salary")}</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportPDF}
            disabled={filteredAdvances.length === 0}
          >
            <Download size={15} />{translateUI("PDF")}</button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportExcel}
            disabled={filteredAdvances.length === 0}
          >
            <FileSpreadsheet size={15} />{translateUI("Excel")}</button>
          {canAdd && <button
            type="button"
            className="btn btn-primary"
            onClick={openAddModal}
          >
            <Plus size={16} />{translateUI("Record Advance")}</button>}
        </div>
      </div>

      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Advances Given")}</div>
            <div className="stat-value">{formatCurrency(stats.totalAll)}</div>
            <div className="stat-sub">{advances.length}{translateUI(" total transactions")}</div>
          </div>
          <div className="stat-icon stat-icon-amber">
            <HandCoins size={21} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("This Month's Advances")}</div>
            <div className="stat-value">{formatCurrency(stats.thisMonth)}</div>
            <div className="stat-sub">{translateUI("Auto-deducted in salary ledger")}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Labourers with Advances")}</div>
            <div className="stat-value">{stats.uniqueLabourers}</div>
            <div className="stat-sub">{translateUI("Click any name for full history")}</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">{translateUI("Complete Advance History")}</h3>
            <p className="card-subtitle">
              {filteredAdvances.length}{translateUI("advance records shown")}</p>
          </div>
        </div>
        <div className="filter-bar">
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              type="text"
              className="form-control"
              placeholder={translateUI("Search by labourer name or notes...")}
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
          />
          <input
            type="date"
            className="form-control"
            style={{ width: 'auto' }}
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>

        {loading ? (
          <LoadingSpinner label="Loading advance history..." />
        ) : filteredAdvances.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <HandCoins size={22} />
            </div>
            <h3>{translateUI("No advance records found")}</h3>
            <p>{translateUI("Click “Record Advance” to issue an advance to a labourer.")}</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{translateUI("Date")}</th>
                  <th>{translateUI("Labour Name")}</th>
                  <th>{translateUI("Land")}</th>
                  <th>{translateUI("Payment Method")}</th>
                  <th className="text-right">{translateUI("Advance Amount")}</th>
                  <th>{translateUI("Notes")}</th>
                  <th className="text-right">{translateUI("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredAdvances.map((adv) => (
                  <tr key={adv.id}>
                    <td>{formatDisplayDate(adv.advance_date)}</td>
                    <td>
                      {adv.labourer_id
                        ? <Link to={`/labourers/${adv.labourer_id}`} className="link-primary">{adv.labourer_name || adv.labourers?.name || 'Labourer'}</Link>
                        : (adv.labourer_name || 'Labourer')}
                    </td>
                    <td>{adv.land_name || '-'}</td>
                    <td>
                      <PaymentMethodBadge method={adv.payment_method} />
                    </td>
                    <td className="text-right">
                      <strong style={{ color: '#b45309' }}>
                        {formatCurrency(adv.amount)}
                      </strong>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{adv.notes || '-'}</td>
                    <td className="text-right">
                      <div className="row-actions">
                        {canEdit && <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => openEditModal(adv)}
                          title={translateUI("Edit Advance")}
                        >
                          <Edit2 size={15} />
                        </button>}
                        {canDelete && <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => setConfirmDelete({ open: true, advance: adv })}
                          title={translateUI("Delete Advance")}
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
                  <td colSpan={4} className="text-right">{translateUI("Total Displayed Advances")}</td>
                  <td className="text-right">
                    {formatCurrency(
                      filteredAdvances.reduce(
                        (s, a) => s + Number(a.amount || 0),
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

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingAdvance ? translateUI('Edit Advance Record') : translateUI('Record Labour Advance')}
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
              form="advance-form"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : editingAdvance ? 'Update Advance' : 'Save Advance'}
            </button>
          </>
        }
      >
        <form id="advance-form" onSubmit={handleSave} className="form-grid">
          <div className="form-group full-width">
            <label className="form-label">{translateUI("Labour Name")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              className="form-control"
              list="advance-labour-suggestions"
              value={form.labourer_name}
              onChange={(e) => {
                const nextName = e.target.value;
                const linked = labourers.find((item) => item.id === form.labourer_id);
                setForm({
                  ...form,
                  labourer_name: nextName,
                  labourer_id: linked?.name.trim().toLowerCase() === nextName.trim().toLowerCase() ||
                    nextName.trim().toLowerCase() === form.labourer_name.trim().toLowerCase() ? linked?.id || '' : '',
                });
              }}
              required
            />
            <datalist id="advance-labour-suggestions">
              {labourers.map((l) => <option key={l.id} value={l.name} />)}
            </datalist>
          </div>

          <div className="form-group full-width">
            <label className="form-label">{translateUI("Link to labour profile (optional)")}</label>
            <select className="form-control" value={form.labourer_id} onChange={(event) => {
              const profile = labourers.find((item) => item.id === event.target.value);
              setForm({
                ...form,
                labourer_id: profile?.id || '',
                labourer_name: profile?.name || form.labourer_name,
              });
            }}>
              <option value="">{translateUI("Keep as manually entered name")}</option>
              {labourers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>

          <div className="form-group full-width">
            <label className="form-label">{translateUI("Land (optional)")}</label>
            <input
              className="form-control"
              list="advance-land-suggestions"
              value={form.land_name}
              onChange={(e) => {
                const nextName = e.target.value;
                const linked = lands.find((item) => item.name.trim().toLowerCase() === nextName.trim().toLowerCase());
                setForm({
                  ...form,
                  land_name: nextName,
                  land_id: linked?.id || (nextName.trim().toLowerCase() === form.land_name.trim().toLowerCase() ? form.land_id : ''),
                });
              }}
            />
            <datalist id="advance-land-suggestions">
              {lands.map((land) => <option key={land.id} value={land.name} />)}
            </datalist>
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Advance Amount (₹)")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              className="form-control"
              placeholder={translateUI("e.g. 1000")}
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">{translateUI("Date")}<span className="required">{translateUI("*")}</span>
            </label>
            <input
              type="date"
              className="form-control"
              value={form.advance_date}
              onChange={(e) => setForm({ ...form, advance_date: e.target.value })}
              required
            />
          </div>

          <div className="form-group full-width">
            <label className="form-label">{translateUI("Payment Method")}<span className="required">{translateUI("*")}</span>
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
            <label className="form-label">{translateUI("Notes")}</label>
            <textarea
              className="form-control"
              placeholder={translateUI("Reason or remarks for the advance")}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmDelete.open}
        onClose={() => setConfirmDelete({ open: false, advance: null })}
        onConfirm={handleDelete}
        loading={deleting}
        title={translateUI("Delete Advance Record")}
        confirmLabel="Delete"
        message={`Delete advance of ${formatCurrency(confirmDelete.advance?.amount)} for ${confirmDelete.advance?.labourer_name || confirmDelete.advance?.labourers?.name}?`}
      />
    </div>
  );
}
