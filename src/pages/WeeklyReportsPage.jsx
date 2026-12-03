import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Search,
  Calendar,
} from 'lucide-react';
import {
  fetchLabourers,
  fetchAttendanceInRange,
  fetchSalaryPayments,
  fetchLabourAdvances,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import LoadingSpinner from '../components/LoadingSpinner';
import { AttendanceBadge } from '../components/StatusBadge';
import { formatCurrency } from '../utils/formatters';
import {
  addDaysISO,
  getRecentWeeks,
  getSundayToSaturdayWeek,
  toISODate,
} from '../utils/dateUtils';
import {
  calculateAttendanceSalary,
  roundCurrency,
} from '../utils/calculations';
import {
  exportWeeklyReportPDF,
  exportWeeklyReportExcel,
} from '../utils/exportReports';

export default function WeeklyReportsPage() {
  const { profile } = useAuth();
  const toast = useToast();

  const [referenceDate, setReferenceDate] = useState(toISODate());
  const week = useMemo(
    () => getSundayToSaturdayWeek(referenceDate),
    [referenceDate]
  );
  const recentWeeks = useMemo(() => getRecentWeeks(20, toISODate()), []);

  const [labourers, setLabourers] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [includeZeroActivity, setIncludeZeroActivity] = useState(true);

  const loadWeeklyData = useCallback(async () => {
    setLoading(true);
    try {
      const [labs, att, pays, advs] = await Promise.all([
        fetchLabourers(),
        fetchAttendanceInRange(week.startDate, week.endDate),
        fetchSalaryPayments(),
        fetchLabourAdvances(),
      ]);
      setLabourers(labs);
      setAttendance(att);
      setPayments(pays);
      setAdvances(advs);
    } catch (err) {
      toast.error(err.message || 'Failed to load weekly report.');
    } finally {
      setLoading(false);
    }
  }, [week.startDate, week.endDate, toast]);

  useEffect(() => {
    loadWeeklyData();
  }, [loadWeeklyData]);

  const reportData = useMemo(() => {
    const q = search.trim().toLowerCase();

    const rows = labourers
      .map((l) => {
        const labAtt = attendance.filter((a) => a.labourer_id === l.id);
        const dailyMap = {};
        let present = 0;
        let absent = 0;
        let halfDay = 0;
        let totalEarned = 0;

        for (const a of labAtt) {
          dailyMap[a.attendance_date] = a;
          if (a.status === 'Present') present += 1;
          else if (a.status === 'Absent') absent += 1;
          else if (a.status === 'Half Day') halfDay += 1;

          totalEarned += Number(
            a.earned_salary ??
              calculateAttendanceSalary(a.status, a.daily_salary_snapshot)
          );
        }

        const weekAdvances = roundCurrency(
          advances
            .filter(
              (adv) =>
                adv.labourer_id === l.id &&
                adv.advance_date >= week.startDate &&
                adv.advance_date <= week.endDate
            )
            .reduce((s, adv) => s + Number(adv.amount || 0), 0)
        );

        const weekPaid = roundCurrency(
          payments
            .filter(
              (pay) =>
                pay.labourer_id === l.id &&
                pay.payment_date >= week.startDate &&
                pay.payment_date <= week.endDate
            )
            .reduce((s, pay) => s + Number(pay.amount || 0), 0)
        );

        const earnedRounded = roundCurrency(totalEarned);
        const remainingInWeek = roundCurrency(
          earnedRounded - weekAdvances - weekPaid
        );

        return {
          id: l.id,
          labour_code: l.labour_code,
          name: l.name,
          mobile: l.mobile,
          status: l.status,
          present,
          absent,
          halfDay,
          totalDaysRecorded: labAtt.length,
          totalEarned: earnedRounded,
          weekAdvances,
          weekPaid,
          remainingInWeek,
          dailyMap,
        };
      })
      .filter((r) => {
        const matchesSearch =
          !q ||
          r.name.toLowerCase().includes(q) ||
          (r.labour_code || '').toLowerCase().includes(q) ||
          (r.mobile || '').toLowerCase().includes(q);
        const hasActivity =
          r.totalDaysRecorded > 0 || r.weekAdvances > 0 || r.weekPaid > 0;
        return matchesSearch && (includeZeroActivity ? r.status === 'Active' || hasActivity : hasActivity);
      });

    const totals = rows.reduce(
      (acc, r) => ({
        present: acc.present + r.present,
        absent: acc.absent + r.absent,
        halfDay: acc.halfDay + r.halfDay,
        totalEarned: roundCurrency(acc.totalEarned + r.totalEarned),
        weekAdvances: roundCurrency(acc.weekAdvances + r.weekAdvances),
        weekPaid: roundCurrency(acc.weekPaid + r.weekPaid),
        remainingInWeek: roundCurrency(acc.remainingInWeek + r.remainingInWeek),
      }),
      {
        present: 0,
        absent: 0,
        halfDay: 0,
        totalEarned: 0,
        weekAdvances: 0,
        weekPaid: 0,
        remainingInWeek: 0,
      }
    );

    return { rows, totals };
  }, [labourers, attendance, advances, payments, week.startDate, week.endDate, search, includeZeroActivity]);

  const goPrevWeek = () => setReferenceDate(addDaysISO(week.startDate, -7));
  const goNextWeek = () => setReferenceDate(addDaysISO(week.startDate, 7));
  const goThisWeek = () => setReferenceDate(toISODate());

  const handleExportPDF = () => {
    exportWeeklyReportPDF({
      plantationName: profile?.plantation_name || 'Cardamom Plantation Estate',
      week,
      rows: reportData.rows,
      totals: reportData.totals,
    });
    toast.success('Weekly PDF report downloaded.');
  };

  const handleExportExcel = () => {
    exportWeeklyReportExcel({
      week,
      rows: reportData.rows,
      totals: reportData.totals,
    });
    toast.success('Weekly Excel report downloaded.');
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>Weekly Attendance &amp; Salary Report</h2>
          <p>
            Sunday to Saturday cycle: <strong>Sunday {week.startDisplay}</strong> to{' '}
            <strong>Saturday {week.endDisplay}</strong>
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportPDF}
            disabled={loading || reportData.rows.length === 0}
          >
            <Download size={15} />
            Export PDF
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExportExcel}
            disabled={loading || reportData.rows.length === 0}
          >
            <FileSpreadsheet size={15} />
            Export Excel
          </button>
        </div>
      </div>

      {/* Week Selector Controls */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-body" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={goPrevWeek}>
              <ChevronLeft size={16} />
              Previous Week
            </button>
            <button type="button" className="btn btn-soft" onClick={goThisWeek}>
              Current Week
            </button>
            <button type="button" className="btn btn-secondary" onClick={goNextWeek}>
              Next Week
              <ChevronRight size={16} />
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <select
              className="form-control"
              style={{ width: 'auto', minWidth: 230 }}
              value={week.startDate}
              onChange={(e) => setReferenceDate(e.target.value)}
              aria-label="Select historical week"
            >
              {!recentWeeks.some((w) => w.startDate === week.startDate) && (
                <option value={week.startDate}>{week.label}</option>
              )}
              {recentWeeks.map((w) => (
                <option key={w.startDate} value={w.startDate}>
                  {w.isCurrent ? `This Week: ${w.label}` : w.label}
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Calendar size={15} color="var(--text-muted)" />
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value)}
                title="Pick any date to jump to its Sunday–Saturday week"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Totals Strip */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Earned (Week)</div>
            <div className="stat-value">{formatCurrency(reportData.totals.totalEarned)}</div>
            <div className="stat-sub">
              {reportData.totals.present} P • {reportData.totals.halfDay} HD •{' '}
              {reportData.totals.absent} A
            </div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Advances (Week)</div>
            <div className="stat-value">{formatCurrency(reportData.totals.weekAdvances)}</div>
            <div className="stat-sub">Deducted from weekly balance</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Salary Paid (Week)</div>
            <div className="stat-value">{formatCurrency(reportData.totals.weekPaid)}</div>
            <div className="stat-sub">Recorded in {week.startDisplay} – {week.endDisplay}</div>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Remaining Salary (Week)</div>
            <div className="stat-value">{formatCurrency(reportData.totals.remainingInWeek)}</div>
            <div className="stat-sub">Earned − Advances − Paid</div>
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Generating Sunday–Saturday weekly report..." />
      ) : (
        <>
          {/* Weekly Summary Table */}
          <div className="card" style={{ marginBottom: 22 }}>
            <div className="card-header">
              <div>
                <h3 className="card-title">Weekly Salary Summary</h3>
                <p className="card-subtitle">
                  Click any labourer&apos;s name to view their complete Individual Labour Report
                </p>
              </div>
            </div>
            <div className="filter-bar">
              <div className="search-input-wrap">
                <Search size={16} />
                <input
                  type="text"
                  className="form-control"
                  placeholder="Search labourer by name, ID, or mobile..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={includeZeroActivity}
                  onChange={(e) => setIncludeZeroActivity(e.target.checked)}
                />
                Show active labourers with no attendance this week
              </label>
            </div>

            {reportData.rows.length === 0 ? (
              <div className="empty-state">
                <h3>No records for this week</h3>
                <p>No attendance or transactions found between {week.startDisplay} and {week.endDisplay}.</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Labour ID</th>
                      <th>Labour Name</th>
                      <th className="text-right">Present</th>
                      <th className="text-right">Absent</th>
                      <th className="text-right">Half Day</th>
                      <th className="text-right">Total Salary</th>
                      <th className="text-right">Advances</th>
                      <th className="text-right">Paid</th>
                      <th className="text-right">Remaining Salary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <span className="badge badge-gray">{r.labour_code}</span>
                        </td>
                        <td>
                          <Link to={`/labourers/${r.id}`} className="link-primary">
                            {r.name}
                          </Link>
                        </td>
                        <td className="text-right">{r.present}</td>
                        <td className="text-right">{r.absent}</td>
                        <td className="text-right">{r.halfDay}</td>
                        <td className="text-right">
                          <strong>{formatCurrency(r.totalEarned)}</strong>
                        </td>
                        <td className="text-right" style={{ color: '#b45309' }}>
                          {formatCurrency(r.weekAdvances)}
                        </td>
                        <td className="text-right" style={{ color: 'var(--green-800)' }}>
                          {formatCurrency(r.weekPaid)}
                        </td>
                        <td className="text-right">
                          <strong
                            style={{
                              color:
                                r.remainingInWeek > 0
                                  ? 'var(--green-800)'
                                  : r.remainingInWeek < 0
                                  ? '#dc2626'
                                  : 'var(--text-secondary)',
                            }}
                          >
                            {formatCurrency(r.remainingInWeek)}
                          </strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>TOTAL ({reportData.rows.length} Labourers)</td>
                      <td className="text-right">{reportData.totals.present}</td>
                      <td className="text-right">{reportData.totals.absent}</td>
                      <td className="text-right">{reportData.totals.halfDay}</td>
                      <td className="text-right">
                        {formatCurrency(reportData.totals.totalEarned)}
                      </td>
                      <td className="text-right">
                        {formatCurrency(reportData.totals.weekAdvances)}
                      </td>
                      <td className="text-right">
                        {formatCurrency(reportData.totals.weekPaid)}
                      </td>
                      <td className="text-right">
                        {formatCurrency(reportData.totals.remainingInWeek)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* Individual Daily Attendance & Work Performed Matrix (Sun - Sat) */}
          {reportData.rows.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">
                    Daily Attendance &amp; Work Performed (Sunday – Saturday)
                  </h3>
                  <p className="card-subtitle">
                    Day-by-day status, task performed, and earned amount for each labourer
                  </p>
                </div>
              </div>
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Labour Name</th>
                      {week.days.map((d) => (
                        <th key={d.date}>
                          <div>{d.shortDay}</div>
                          <div style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--text-muted)' }}>
                            {d.shortDisplay}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <Link to={`/labourers/${r.id}`} className="link-primary">
                            {r.name}
                          </Link>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {r.labour_code}
                          </div>
                        </td>
                        {week.days.map((d) => {
                          const cell = r.dailyMap[d.date];
                          if (!cell) {
                            return (
                              <td key={d.date} style={{ color: 'var(--text-muted)' }}>
                                —
                              </td>
                            );
                          }
                          return (
                            <td key={d.date}>
                              <div className="day-cell-box">
                                <AttendanceBadge status={cell.status} />
                                <span
                                  className="day-cell-work"
                                  title={cell.work_performed}
                                >
                                  {cell.work_performed}
                                </span>
                                <span style={{ fontSize: 11.5, fontWeight: 600 }}>
                                  {formatCurrency(cell.earned_salary)}
                                </span>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
