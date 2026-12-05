import { t as translateUI } from '../utils/i18n';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Phone,
  MapPin,
  Calendar,
  IndianRupee,
} from 'lucide-react';
import {
  fetchLabourerById,
  fetchAttendanceForLabourer,
  fetchSalaryPayments,
  fetchLabourAdvances,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import LoadingSpinner from '../components/LoadingSpinner';
import {
  AttendanceBadge,
  LabourStatusBadge,
  PaymentMethodBadge,
} from '../components/StatusBadge';
import { formatCurrency } from '../utils/formatters';
import {
  formatDisplayDate,
  formatMonthYear,
  getSundayToSaturdayWeek,
} from '../utils/dateUtils';
import {
  calculateAttendanceSalary,
  calculateLabourSalaryLedger,
  roundCurrency,
} from '../utils/calculations';
import {
  exportIndividualReportPDF,
  exportIndividualReportExcel,
} from '../utils/exportReports';

export default function IndividualLabourReportPage() {
  const { id } = useParams();
  const { profile } = useAuth();
  const toast = useToast();

  const [labourer, setLabourer] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('attendance');
  const [monthFilter, setMonthFilter] = useState('All');

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const [lab, att, pays, advs] = await Promise.all([
        fetchLabourerById(id),
        fetchAttendanceForLabourer(id),
        fetchSalaryPayments(id),
        fetchLabourAdvances(id),
      ]);
      setLabourer(lab);
      setAttendance(att);
      setPayments(pays);
      setAdvances(advs);
    } catch (err) {
      toast.error(err.message || 'Failed to load individual labour report.');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const ledger = useMemo(
    () => calculateLabourSalaryLedger(attendance, payments, advances),
    [attendance, payments, advances]
  );

  // Weekly salary reports grouped by Sunday-to-Saturday weeks
  const weeklyHistory = useMemo(() => {
    const weekMap = {};

    const ensureWeek = (dateStr) => {
      const w = getSundayToSaturdayWeek(dateStr);
      if (!weekMap[w.startDate]) {
        weekMap[w.startDate] = {
          startDate: w.startDate,
          endDate: w.endDate,
          startDisplay: w.startDisplay,
          endDisplay: w.endDisplay,
          present: 0,
          absent: 0,
          halfDay: 0,
          totalEarned: 0,
          weekAdvances: 0,
          weekPaid: 0,
          remaining: 0,
        };
      }
      return weekMap[w.startDate];
    };

    for (const a of attendance) {
      const bucket = ensureWeek(a.attendance_date);
      if (a.status === 'Present') bucket.present += 1;
      else if (a.status === 'Absent') bucket.absent += 1;
      else if (a.status === 'Half Day') bucket.halfDay += 1;
      const earned = Number(
        a.earned_salary ??
          calculateAttendanceSalary(a.status, a.daily_salary_snapshot)
      );
      bucket.totalEarned = roundCurrency(bucket.totalEarned + earned);
    }

    for (const adv of advances) {
      const bucket = ensureWeek(adv.advance_date);
      bucket.weekAdvances = roundCurrency(
        bucket.weekAdvances + Number(adv.amount || 0)
      );
    }

    for (const pay of payments) {
      const bucket = ensureWeek(pay.payment_date);
      bucket.weekPaid = roundCurrency(bucket.weekPaid + Number(pay.amount || 0));
    }

    return Object.values(weekMap)
      .map((w) => ({
        ...w,
        remaining: roundCurrency(w.totalEarned - w.weekAdvances - w.weekPaid),
      }))
      .sort((a, b) => (b.startDate > a.startDate ? 1 : -1));
  }, [attendance, advances, payments]);

  // Monthly attendance summary
  const monthlySummary = useMemo(() => {
    const monthMap = {};
    for (const a of attendance) {
      const monthKey = (a.attendance_date || '').slice(0, 7);
      if (!monthKey) continue;
      if (!monthMap[monthKey]) {
        monthMap[monthKey] = {
          month: monthKey,
          present: 0,
          halfDay: 0,
          absent: 0,
          totalEarned: 0,
        };
      }
      if (a.status === 'Present') monthMap[monthKey].present += 1;
      else if (a.status === 'Half Day') monthMap[monthKey].halfDay += 1;
      else if (a.status === 'Absent') monthMap[monthKey].absent += 1;
      monthMap[monthKey].totalEarned = roundCurrency(
        monthMap[monthKey].totalEarned + Number(a.earned_salary || 0)
      );
    }
    return Object.values(monthMap).sort((a, b) => (b.month > a.month ? 1 : -1));
  }, [attendance]);

  const filteredAttendance = useMemo(() => {
    if (monthFilter === 'All') return attendance;
    return attendance.filter((a) => (a.attendance_date || '').startsWith(monthFilter));
  }, [attendance, monthFilter]);

  if (loading) {
    return <LoadingSpinner label="Loading individual labour report..." />;
  }

  if (!labourer) {
    return (
      <div className="card">
        <div className="empty-state">
          <h3>{translateUI("Labourer not found")}</h3>
          <p>{translateUI("This labourer record may have been deleted.")}</p>
          <Link to="/labourers" className="btn btn-primary" style={{ marginTop: 14 }}>{translateUI("Back to Labour Management")}</Link>
        </div>
      </div>
    );
  }

  const handleExportPDF = () => {
    exportIndividualReportPDF({
      plantationName: profile?.plantation_name || 'Cardamom Plantation Estate',
      labourer,
      ledger,
      attendance,
      weeklyHistory,
      monthlySummary,
      payments,
      advances,
    });
    toast.success('Individual PDF report downloaded.');
  };

  const handleExportExcel = () => {
    exportIndividualReportExcel({
      labourer,
      ledger,
      attendance,
      weeklyHistory,
      monthlySummary,
      payments,
      advances,
    });
    toast.success('Individual Excel report downloaded.');
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/labourers" className="btn btn-sm btn-secondary">
              <ArrowLeft size={15} />{translateUI("Back")}</Link>
            <h2>
              {labourer.name}{' '}
              <span className="badge badge-gray" style={{ verticalAlign: 'middle' }}>
                {labourer.labour_code}
              </span>
            </h2>
            <LabourStatusBadge status={labourer.status} />
          </div>
          <p style={{ marginTop: 8 }}>{translateUI("Complete attendance, work history, weekly & monthly reports, payments, and advances")}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={handleExportPDF}>
            <Download size={15} />{translateUI("Export PDF")}</button>
          <button type="button" className="btn btn-primary" onClick={handleExportExcel}>
            <FileSpreadsheet size={15} />{translateUI("Export Excel")}</button>
        </div>
      </div>

      {/* Personal Details Card */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          <div>
            <div className="stat-label">{translateUI("Mobile Number")}</div>
            <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Phone size={15} color="var(--green-700)" />
              {labourer.mobile}
            </div>
          </div>
          <div>
            <div className="stat-label">{translateUI("Registered Daily Salary")}</div>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--green-800)' }}>
              <IndianRupee size={15} />
              {formatCurrency(labourer.daily_salary)}{translateUI("/ day")}</div>
          </div>
          <div>
            <div className="stat-label">{translateUI("Joining Date")}</div>
            <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Calendar size={15} color="var(--green-700)" />
              {formatDisplayDate(labourer.joining_date)}
            </div>
          </div>
          <div>
            <div className="stat-label">{translateUI("Address")}</div>
            <div style={{ fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)' }}>
              <MapPin size={15} color="var(--green-700)" style={{ flexShrink: 0 }} />
              {labourer.address || 'Not provided'}
            </div>
          </div>
        </div>
      </div>

      {/* Financial Summary KPI Cards */}
      <div className="stats-grid" style={{ marginBottom: 22 }}>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Salary Earned")}</div>
            <div className="stat-value">{formatCurrency(ledger.totalEarned)}</div>
            <div className="stat-sub">
              {ledger.present}{translateUI(" Present • ")}{ledger.halfDay}{translateUI(" Half Day • ")}{ledger.absent}{translateUI("Absent")}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Salary Paid")}</div>
            <div className="stat-value">{formatCurrency(ledger.totalPaid)}</div>
            <div className="stat-sub">{payments.length}{translateUI(" payment entries")}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Total Advances")}</div>
            <div className="stat-value">{formatCurrency(ledger.totalAdvances)}</div>
            <div className="stat-sub">{advances.length}{translateUI(" advance entries")}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">{translateUI("Pending / Remaining Salary")}</div>
            <div
              className="stat-value"
              style={{
                color: ledger.remainingSalary < 0 ? '#dc2626' : 'var(--green-800)',
              }}
            >
              {formatCurrency(ledger.remainingSalary)}
            </div>
            <div className="stat-sub">{translateUI("Earned − Advances − Paid")}</div>
          </div>
        </div>
      </div>

      {/* Detailed Tabs */}
      <div className="card">
        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'attendance' ? 'active' : ''}`}
            onClick={() => setActiveTab('attendance')}
          >{translateUI("Daily Attendance & Work History (")}{attendance.length}{translateUI(")")}</button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'weekly' ? 'active' : ''}`}
            onClick={() => setActiveTab('weekly')}
          >{translateUI("Weekly Salary Reports (")}{weeklyHistory.length}{translateUI(")")}</button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'monthly' ? 'active' : ''}`}
            onClick={() => setActiveTab('monthly')}
          >{translateUI("Monthly Summary (")}{monthlySummary.length}{translateUI(")")}</button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'payments' ? 'active' : ''}`}
            onClick={() => setActiveTab('payments')}
          >{translateUI("Salary Payments (")}{payments.length}{translateUI(")")}</button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'advances' ? 'active' : ''}`}
            onClick={() => setActiveTab('advances')}
          >{translateUI("Advance History (")}{advances.length}{translateUI(")")}</button>
        </div>

        {activeTab === 'attendance' && (
          <div>
            {monthlySummary.length > 0 && (
              <div className="filter-bar">
                <span className="form-label" style={{ margin: 0 }}>{translateUI("Filter Month:")}</span>
                <select
                  className="form-control"
                  style={{ width: 'auto', minWidth: 180 }}
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                >
                  <option value="All">{translateUI("All Months")}</option>
                  {monthlySummary.map((m) => (
                    <option key={m.month} value={m.month}>
                      {formatMonthYear(m.month)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {filteredAttendance.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No attendance history found")}</h3>
                <p>{translateUI("Attendance records for this labourer will appear here.")}</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Date")}</th>
                      <th>{translateUI("Status")}</th>
                      <th>{translateUI("Work Performed")}</th>
                      <th className="text-right">{translateUI("Daily Rate")}</th>
                      <th className="text-right">{translateUI("Earned Salary")}</th>
                      <th>{translateUI("Notes")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAttendance.map((a) => (
                      <tr key={a.id}>
                        <td>{formatDisplayDate(a.attendance_date)}</td>
                        <td>
                          <AttendanceBadge status={a.status} />
                        </td>
                        <td>{a.work_performed}</td>
                        <td className="text-right">
                          {formatCurrency(a.daily_salary_snapshot)}
                        </td>
                        <td className="text-right">
                          <strong>{formatCurrency(a.earned_salary)}</strong>
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>{a.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'weekly' && (
          <div>
            {weeklyHistory.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No weekly records yet")}</h3>
                <p>{translateUI("Weekly summaries (Sunday to Saturday) will appear once activity is logged.")}</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Week (Sun – Sat)")}</th>
                      <th className="text-right">{translateUI("Present")}</th>
                      <th className="text-right">{translateUI("Absent")}</th>
                      <th className="text-right">{translateUI("Half Day")}</th>
                      <th className="text-right">{translateUI("Earned")}</th>
                      <th className="text-right">{translateUI("Advances")}</th>
                      <th className="text-right">{translateUI("Paid")}</th>
                      <th className="text-right">{translateUI("Remaining")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weeklyHistory.map((w) => (
                      <tr key={w.startDate}>
                        <td>
                          <strong>
                            {w.startDisplay}{translateUI(" – ")}{w.endDisplay}
                          </strong>
                        </td>
                        <td className="text-right">{w.present}</td>
                        <td className="text-right">{w.absent}</td>
                        <td className="text-right">{w.halfDay}</td>
                        <td className="text-right">
                          <strong>{formatCurrency(w.totalEarned)}</strong>
                        </td>
                        <td className="text-right">{formatCurrency(w.weekAdvances)}</td>
                        <td className="text-right">{formatCurrency(w.weekPaid)}</td>
                        <td className="text-right">
                          <strong>{formatCurrency(w.remaining)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'monthly' && (
          <div>
            {monthlySummary.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No monthly attendance data")}</h3>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Month")}</th>
                      <th className="text-right">{translateUI("Present Days")}</th>
                      <th className="text-right">{translateUI("Half Days")}</th>
                      <th className="text-right">{translateUI("Absent Days")}</th>
                      <th className="text-right">{translateUI("Total Salary Earned")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthlySummary.map((m) => (
                      <tr key={m.month}>
                        <td>
                          <strong>{formatMonthYear(m.month)}</strong>
                        </td>
                        <td className="text-right">{m.present}</td>
                        <td className="text-right">{m.halfDay}</td>
                        <td className="text-right">{m.absent}</td>
                        <td className="text-right">
                          <strong>{formatCurrency(m.totalEarned)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'payments' && (
          <div>
            {payments.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No salary payments recorded")}</h3>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Payment Date")}</th>
                      <th>{translateUI("Method")}</th>
                      <th className="text-right">{translateUI("Amount")}</th>
                      <th>{translateUI("Notes")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td>{formatDisplayDate(p.payment_date)}</td>
                        <td>
                          <PaymentMethodBadge method={p.payment_method} />
                        </td>
                        <td className="text-right">
                          <strong>{formatCurrency(p.amount)}</strong>
                        </td>
                        <td>{p.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'advances' && (
          <div>
            {advances.length === 0 ? (
              <div className="empty-state">
                <h3>{translateUI("No advances given")}</h3>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{translateUI("Advance Date")}</th>
                      <th>{translateUI("Method")}</th>
                      <th className="text-right">{translateUI("Amount")}</th>
                      <th>{translateUI("Notes")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances.map((adv) => (
                      <tr key={adv.id}>
                        <td>{formatDisplayDate(adv.advance_date)}</td>
                        <td>
                          <PaymentMethodBadge method={adv.payment_method} />
                        </td>
                        <td className="text-right">
                          <strong>{formatCurrency(adv.amount)}</strong>
                        </td>
                        <td>{adv.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
