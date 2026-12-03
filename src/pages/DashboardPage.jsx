import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  IndianRupee,
  Wallet,
  AlertCircle,
  RefreshCw,
  CalendarCheck,
  FileSpreadsheet,
  ArrowRight,
  HandCoins,
  Sprout,
} from 'lucide-react';
import {
  fetchLabourers,
  fetchAllAttendance,
  fetchSalaryPayments,
  fetchLabourAdvances,
  fetchLands,
} from '../services/api';
import { useToast } from '../contexts/ToastContext';
import LoadingSpinner from '../components/LoadingSpinner';
import { AttendanceBadge, PaymentMethodBadge } from '../components/StatusBadge';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import {
  toISODate,
  formatDisplayDate,
  getSundayToSaturdayWeek,
} from '../utils/dateUtils';
import { calculateAttendanceSalary, roundCurrency } from '../utils/calculations';

export default function DashboardPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [labourers, setLabourers] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [payments, setPayments] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [lands, setLands] = useState([]);

  const todayISO = toISODate();
  const currentWeek = useMemo(() => getSundayToSaturdayWeek(todayISO), [todayISO]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [labData, attData, payData, advData, landData] = await Promise.all([
        fetchLabourers(),
        fetchAllAttendance(),
        fetchSalaryPayments(),
        fetchLabourAdvances(),
        fetchLands(),
      ]);
      setLabourers(labData);
      setAttendance(attData);
      setPayments(payData);
      setAdvances(advData);
      setLands(landData);
    } catch (err) {
      toast.error(err.message || 'Failed to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const metrics = useMemo(() => {
    const activeLabourers = labourers.filter((l) => l.status === 'Active').length;
    const totalLabourers = labourers.length;

    const todayRows = attendance.filter((a) => a.attendance_date === todayISO);
    const todayPresent = todayRows.filter((a) => a.status === 'Present').length;
    const todayAbsent = todayRows.filter((a) => a.status === 'Absent').length;
    const todayHalfDay = todayRows.filter((a) => a.status === 'Half Day').length;
    const todayExpense = roundCurrency(
      todayRows.reduce(
        (sum, a) =>
          sum +
          Number(
            a.earned_salary ??
              calculateAttendanceSalary(a.status, a.daily_salary_snapshot)
          ),
        0
      )
    );

    const weekRows = attendance.filter(
      (a) =>
        a.attendance_date >= currentWeek.startDate &&
        a.attendance_date <= currentWeek.endDate
    );
    const weekTotalSalary = roundCurrency(
      weekRows.reduce(
        (sum, a) =>
          sum +
          Number(
            a.earned_salary ??
              calculateAttendanceSalary(a.status, a.daily_salary_snapshot)
          ),
        0
      )
    );

    // Pending salary summed across all labourers: (earned - advances - paid)
    const totalEarnedAll = attendance.reduce(
      (sum, a) =>
        sum +
        Number(
          a.earned_salary ??
            calculateAttendanceSalary(a.status, a.daily_salary_snapshot)
        ),
      0
    );
    const totalPaidAll = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const totalAdvancesAll = advances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
    const pendingSalary = roundCurrency(
      Math.max(0, totalEarnedAll - totalPaidAll - totalAdvancesAll)
    );

    const dailyWeekSummary = currentWeek.days.map((day) => {
      const dayRows = weekRows.filter((r) => r.attendance_date === day.date);
      const present = dayRows.filter((r) => r.status === 'Present').length;
      const halfDay = dayRows.filter((r) => r.status === 'Half Day').length;
      const absent = dayRows.filter((r) => r.status === 'Absent').length;
      const expense = roundCurrency(
        dayRows.reduce(
          (sum, r) =>
            sum +
            Number(
              r.earned_salary ??
                calculateAttendanceSalary(r.status, r.daily_salary_snapshot)
            ),
          0
        )
      );
      return {
        ...day,
        present,
        halfDay,
        absent,
        totalMarked: dayRows.length,
        expense,
      };
    });

    const landExpenses = lands.map((land) => ({
      ...land,
      expense: roundCurrency(
        weekRows
          .filter((row) => row.land_id === land.id)
          .reduce((sum, row) => sum + Number(
            row.earned_salary ??
              calculateAttendanceSalary(row.status, row.daily_salary_snapshot)
          ), 0)
      ),
    }));

    const maxDayExpense = Math.max(
      1,
      ...dailyWeekSummary.map((d) => d.expense)
    );

    // Recent labour activity across attendance, payments, and advances
    const activity = [
      ...attendance.slice(0, 15).map((a) => ({
        id: `att-${a.id}`,
        kind: 'attendance',
        timestamp: a.updated_at || a.created_at,
        date: a.attendance_date,
        labourerId: a.labourer_id,
        labourName: a.labourer_name || a.labourers?.name || 'Labourer',
        status: a.status,
        detail: a.work_performed,
        amount: Number(
          a.earned_salary ??
            calculateAttendanceSalary(a.status, a.daily_salary_snapshot)
        ),
      })),
      ...payments.slice(0, 10).map((p) => ({
        id: `pay-${p.id}`,
        kind: 'payment',
        timestamp: p.created_at,
        date: p.payment_date,
        labourerId: p.labourer_id,
        labourName: p.labourer_name || p.labourers?.name || 'Labourer',
        method: p.payment_method,
        detail: 'Salary Payment',
        amount: Number(p.amount),
      })),
      ...advances.slice(0, 10).map((adv) => ({
        id: `adv-${adv.id}`,
        kind: 'advance',
        timestamp: adv.created_at,
        date: adv.advance_date,
        labourerId: adv.labourer_id,
        labourName: adv.labourer_name || adv.labourers?.name || 'Labourer',
        method: adv.payment_method,
        detail: 'Advance Given',
        amount: Number(adv.amount),
      })),
    ]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 10);

    return {
      totalLabourers,
      totalLands: lands.length,
      activeLabourers,
      todayPresent,
      todayAbsent,
      todayHalfDay,
      todayExpense,
      weekTotalSalary,
      pendingSalary,
      dailyWeekSummary,
      landExpenses,
      maxDayExpense,
      activity,
    };
  }, [labourers, attendance, payments, advances, lands, todayISO, currentWeek]);

  if (loading) {
    return <LoadingSpinner label="Loading plantation dashboard..." />;
  }

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>Plantation Overview</h2>
          <p>
            Live attendance, daily expense, and weekly payroll ({currentWeek.label})
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={loadDashboard}>
            <RefreshCw size={15} />
            Refresh
          </button>
          <Link to="/attendance" className="btn btn-primary">
            <CalendarCheck size={15} />
            Mark Attendance
          </Link>
          <Link to="/weekly-reports" className="btn btn-soft">
            <FileSpreadsheet size={15} />
            Weekly Report
          </Link>
        </div>
      </div>

      {/* 7 Required KPI Cards */}
      <div className="stats-grid">
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Labourers</div>
            <div className="stat-value">{metrics.totalLabourers}</div>
            <div className="stat-sub">{metrics.activeLabourers} Active on roll</div>
          </div>
          <div className="stat-icon stat-icon-green">
            <Users size={21} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Total Lands</div>
            <div className="stat-value">{metrics.totalLands}</div>
            <div className="stat-sub">Managed plantation locations</div>
          </div>
          <div className="stat-icon stat-icon-green"><Sprout size={21} /></div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Today&apos;s Present</div>
            <div className="stat-value">{metrics.todayPresent}</div>
            <div className="stat-sub">100% daily wage</div>
          </div>
          <div className="stat-icon stat-icon-green">
            <UserCheck size={21} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Today&apos;s Absent</div>
            <div className="stat-value">{metrics.todayAbsent}</div>
            <div className="stat-sub">₹0 earned</div>
          </div>
          <div className="stat-icon stat-icon-red">
            <UserX size={21} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Today&apos;s Half-Day</div>
            <div className="stat-value">{metrics.todayHalfDay}</div>
            <div className="stat-sub">50% daily wage</div>
          </div>
          <div className="stat-icon stat-icon-amber">
            <Clock size={21} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Today&apos;s Labour Expense</div>
            <div className="stat-value">{formatCurrency(metrics.todayExpense)}</div>
            <div className="stat-sub">{formatDisplayDate(todayISO)}</div>
          </div>
          <div className="stat-icon stat-icon-green">
            <IndianRupee size={21} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">This Week&apos;s Total Salary</div>
            <div className="stat-value">{formatCurrency(metrics.weekTotalSalary)}</div>
            <div className="stat-sub">
              {currentWeek.startDisplay} – {currentWeek.endDisplay}
            </div>
          </div>
          <div className="stat-icon stat-icon-blue">
            <Wallet size={21} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Pending Salary</div>
            <div className="stat-value">{formatCurrency(metrics.pendingSalary)}</div>
            <div className="stat-sub">Net earned minus advances &amp; paid</div>
          </div>
          <div className="stat-icon stat-icon-amber">
            <AlertCircle size={21} />
          </div>
        </div>
      </div>

      <div className="dashboard-grid">
        {/* Weekly Attendance Summary (Sunday - Saturday) */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Weekly Attendance Summary (Sun – Sat)</h3>
              <p className="card-subtitle">
                Sunday {currentWeek.startDisplay} to Saturday {currentWeek.endDisplay}
              </p>
            </div>
            <Link to="/weekly-reports" className="btn btn-sm btn-soft">
              Full Report <ArrowRight size={14} />
            </Link>
          </div>
          <div className="card-body">
            <div className="week-chart" aria-label="Weekly daily expense chart">
              {metrics.dailyWeekSummary.map((d) => {
                const heightPct =
                  d.expense > 0
                    ? Math.max(8, Math.round((d.expense / metrics.maxDayExpense) * 100))
                    : 0;
                return (
                  <div key={d.date} className="week-bar-col">
                    <div className="week-bar-amount">
                      {d.expense > 0 ? formatCurrency(d.expense) : '₹0'}
                    </div>
                    <div className="week-bar-track" title={`${d.fullDay}: ${formatCurrency(d.expense)}`}>
                      <div
                        className="week-bar-fill"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <div className="week-bar-day">{d.shortDay}</div>
                    <div className="week-bar-date">{d.shortDisplay}</div>
                  </div>
                );
              })}
            </div>

            <div className="table-responsive" style={{ marginTop: 18 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th className="text-center">Present</th>
                    <th className="text-center">Half Day</th>
                    <th className="text-center">Absent</th>
                    <th className="text-right">Expense</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.dailyWeekSummary.map((d) => (
                    <tr key={d.date}>
                      <td>
                        <strong>{d.shortDay}</strong>{' '}
                        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                          ({d.display})
                        </span>
                      </td>
                      <td className="text-center">{d.present}</td>
                      <td className="text-center">{d.halfDay}</td>
                      <td className="text-center">{d.absent}</td>
                      <td className="text-right">
                        <strong>{formatCurrency(d.expense)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card" style={{ marginTop: 22 }}>
              <div className="card-header">
                <div>
                  <h3 className="card-title">Current Week: Land-wise Labour Expenses</h3>
                  <p className="card-subtitle">{currentWeek.startDisplay} – {currentWeek.endDisplay}; entries without a linked land are not included here.</p>
                </div>
                <Link to="/lands" className="btn btn-sm btn-soft">Manage Lands <ArrowRight size={14} /></Link>
              </div>
              {metrics.landExpenses.length === 0 ? (
                <div className="card-body"><div className="empty-state"><p>Add lands and assign attendance entries to view land-wise expenses.</p></div></div>
              ) : (
                <div className="table-responsive">
                  <table className="data-table">
                    <thead><tr><th>Land</th><th>Location</th><th className="text-right">Weekly Expense</th></tr></thead>
                    <tbody>{metrics.landExpenses.map((land) => <tr key={land.id}>
                      <td><strong>{land.name}</strong></td><td>{land.location || '-'}</td><td className="text-right">{formatCurrency(land.expense)}</td>
                    </tr>)}</tbody>
                    <tfoot><tr><td colSpan={2}>Combined assigned-land expense</td><td className="text-right">{formatCurrency(metrics.landExpenses.reduce((sum, land) => sum + land.expense, 0))}</td></tr></tfoot>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recent Labour Activity */}
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Recent Labour Activity</h3>
              <p className="card-subtitle">Latest attendance, payments &amp; advances</p>
            </div>
            <Link to="/labourers" className="btn btn-sm btn-secondary">
              All Labourers
            </Link>
          </div>
          <div className="card-body">
            {metrics.activity.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <CalendarCheck size={22} />
                </div>
                <h3>No activity recorded yet</h3>
                <p>Add labourers and mark daily attendance to see live updates here.</p>
              </div>
            ) : (
              <div className="activity-list">
                {metrics.activity.map((item) => (
                  <div key={item.id} className="activity-item">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {item.labourerId
                          ? <Link to={`/labourers/${item.labourerId}`} className="link-primary">{item.labourName}</Link>
                          : <strong>{item.labourName}</strong>}
                        {item.kind === 'attendance' && (
                          <AttendanceBadge status={item.status} />
                        )}
                        {item.kind === 'payment' && (
                          <span className="badge badge-blue">
                            <Wallet size={11} /> Salary Paid
                          </span>
                        )}
                        {item.kind === 'advance' && (
                          <span className="badge badge-amber">
                            <HandCoins size={11} /> Advance
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                        {item.detail} • Date: {formatDisplayDate(item.date)}
                        {item.method && (
                          <>
                            {' '}
                            • <PaymentMethodBadge method={item.method} />
                          </>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        Updated {formatDateTime(item.timestamp)}
                      </div>
                    </div>
                    <div style={{ fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--green-800)' }}>
                      {formatCurrency(item.amount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
