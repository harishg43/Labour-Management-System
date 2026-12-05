import { t as translateUI, translateExact } from '../utils/i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import LoadingSpinner from '../components/LoadingSpinner';
import { useToast } from '../contexts/ToastContext';
import { fetchAllAttendance, fetchLabourAdvances, fetchLands, fetchSalaryPayments } from '../services/api';
import { calculateAttendanceSalary, roundCurrency } from '../utils/calculations';
import { getSundayToSaturdayWeek, toISODate } from '../utils/dateUtils';
import { formatCurrency, formatCurrencyPDF } from '../utils/formatters';
import { exportRowsToExcel, exportTableToPDF } from '../utils/exportReports';

const REPORTS = [
  { value: 'daily', label: 'Daily Attendance Report' },
  { value: 'weekly', label: 'Weekly Sunday-to-Saturday Report' },
  { value: 'monthly', label: 'Monthly Labour Expense Report' },
  { value: 'individual', label: 'Individual Labour History' },
  { value: 'land', label: 'Land-wise Expense Report' },
  { value: 'combined', label: 'Combined Estate Expense Report' },
];

export default function ReportsPage({ defaultReport = 'daily' }) {
  const toast = useToast();
  const [reportType, setReportType] = useState(defaultReport);
  const [referenceDate, setReferenceDate] = useState(toISODate());
  const [month, setMonth] = useState(toISODate().slice(0, 7));
  const [landPeriod, setLandPeriod] = useState('weekly');
  const [combinedPeriod, setCombinedPeriod] = useState('daily');
  const [individualName, setIndividualName] = useState('');
  const [individualFrom, setIndividualFrom] = useState('');
  const [individualTo, setIndividualTo] = useState('');
  const [landFilter, setLandFilter] = useState('All');
  const [attendance, setAttendance] = useState([]);
  const [lands, setLands] = useState([]);
  const [payments, setPayments] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, landRows, paymentRows, advanceRows] = await Promise.all([
        fetchAllAttendance(),
        fetchLands(),
        fetchSalaryPayments(),
        fetchLabourAdvances(),
      ]);
      setAttendance(rows);
      setLands(landRows);
      setPayments(paymentRows);
      setAdvances(advanceRows);
    } catch (error) {
      toast.error(error.message || 'Could not load reports.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const range = useMemo(() => {
    if (reportType === 'individual') return { start: '0000-01-01', end: '9999-12-31', label: 'All dates' };
    if (reportType === 'weekly') {
      const week = getSundayToSaturdayWeek(referenceDate);
      return { start: week.startDate, end: week.endDate, label: week.label };
    }
    if (reportType === 'monthly') {
      const [year, selectedMonth] = month.split('-').map(Number);
      const lastDay = new Date(year, selectedMonth, 0).getDate();
      return {
        start: `${month}-01`,
        end: `${month}-${String(lastDay).padStart(2, '0')}`,
        label: month,
      };
    }
    if (reportType === 'land' && landPeriod === 'weekly') {
      const week = getSundayToSaturdayWeek(referenceDate);
      return { start: week.startDate, end: week.endDate, label: week.label };
    }
    if (reportType === 'land' && landPeriod === 'monthly') {
      const [year, selectedMonth] = month.split('-').map(Number);
      const lastDay = new Date(year, selectedMonth, 0).getDate();
      return {
        start: `${month}-01`,
        end: `${month}-${String(lastDay).padStart(2, '0')}`,
        label: month,
      };
    }
    if (reportType === 'combined' && combinedPeriod === 'weekly') {
      const week = getSundayToSaturdayWeek(referenceDate);
      return { start: week.startDate, end: week.endDate, label: week.label };
    }
    if (reportType === 'combined' && combinedPeriod === 'monthly') {
      const [year, selectedMonth] = month.split('-').map(Number);
      const lastDay = new Date(year, selectedMonth, 0).getDate();
      return {
        start: `${month}-01`,
        end: `${month}-${String(lastDay).padStart(2, '0')}`,
        label: month,
      };
    }
    return { start: referenceDate, end: referenceDate, label: referenceDate };
  }, [reportType, referenceDate, month, landPeriod, combinedPeriod]);

  const matchingEntries = useMemo(() => attendance.filter((row) => {
    const inRange = reportType === 'individual'
      ? (!individualFrom || row.attendance_date >= individualFrom) &&
        (!individualTo || row.attendance_date <= individualTo)
      : row.attendance_date >= range.start && row.attendance_date <= range.end;
    const matchesLand = reportType === 'weekly' || reportType === 'individual' || landFilter === 'All' ||
      (landFilter === 'Unassigned' ? !row.land_id : row.land_id === landFilter);
    const name = row.labourer_name || row.labourers?.name || '';
    const matchesPerson = reportType !== 'individual' ||
      !individualName.trim() || name.toLowerCase().includes(individualName.trim().toLowerCase());
    return inRange && matchesLand && matchesPerson;
  }), [attendance, range, landFilter, reportType, individualName, individualFrom, individualTo]);

  const expensesByLand = useMemo(() => {
    const groups = new Map();
    for (const row of matchingEntries) {
      const key = row.land_id || `name:${(row.land_name || 'Unassigned').trim().toLowerCase()}`;
      const label = row.land_name || row.lands?.name || 'Unassigned';
      const group = groups.get(key) || { name: label, location: row.lands?.location || '', entries: 0, expense: 0 };
      group.entries += 1;
      group.expense += Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot));
      groups.set(key, group);
    }
    return [...groups.values()].map((group) => ({ ...group, expense: roundCurrency(group.expense) }))
      .sort((a, b) => b.expense - a.expense);
  }, [matchingEntries]);

  const totalExpense = roundCurrency(matchingEntries.reduce(
    (sum, row) => sum + Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot)),
    0
  ));

  const individualTransactions = useMemo(() => {
    const query = individualName.trim().toLowerCase();
    const inDateRange = (date) =>
      (!individualFrom || date >= individualFrom) &&
      (!individualTo || date <= individualTo);
    const matchesName = (row) => {
      const name = row.labourer_name || row.labourers?.name || '';
      return !query || name.toLowerCase().includes(query);
    };
    const relevantPayments = payments.filter((row) => inDateRange(row.payment_date) && matchesName(row));
    const relevantAdvances = advances.filter((row) => inDateRange(row.advance_date) && matchesName(row));
    return {
      payments: relevantPayments,
      advances: relevantAdvances,
      totalPaid: roundCurrency(relevantPayments.reduce((sum, row) => sum + Number(row.amount || 0), 0)),
      totalAdvances: roundCurrency(relevantAdvances.reduce((sum, row) => sum + Number(row.amount || 0), 0)),
    };
  }, [payments, advances, individualName, individualFrom, individualTo]);

  const reportRows = useMemo(() => {
    if (reportType === 'weekly') {
      const week = getSundayToSaturdayWeek(referenceDate);
      const grouped = new Map();
      const personKey = (row) => row.labourer_id
        ? `id:${row.labourer_id}`
        : `name:${(row.labourer_name || row.labourers?.name || '').trim().toLowerCase()}`;
      for (const row of matchingEntries) {
        const name = row.labourer_name || row.labourers?.name || 'Unknown';
        const key = personKey(row);
        const item = grouped.get(key) || {
          key,
          'Labour Name': name,
          'Land(s)': '',
          'Present Days': 0,
          'Absent Days': 0,
          'Half Days': 0,
          'Leave Days': 0,
          'Earned Salary (INR)': 0,
          'Total Advances (INR)': 0,
          'Total Paid (INR)': 0,
          _lands: new Set(),
          _days: {},
        };
        const landName = row.land_name || row.lands?.name || 'Unassigned';
        item._lands.add(landName);
        const dayEntries = item._days[row.attendance_date] || [];
        dayEntries.push(`${translateExact(row.status)}${row.work_performed ? `: ${row.work_performed}` : ''} [${landName}]`);
        item._days[row.attendance_date] = dayEntries;
        if (row.status === 'Present') item['Present Days'] += 1;
        if (row.status === 'Absent') item['Absent Days'] += 1;
        if (row.status === 'Half Day') item['Half Days'] += 1;
        if (row.status === 'Leave') item['Leave Days'] += 1;
        item['Earned Salary (INR)'] += Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot));
        grouped.set(key, item);
      }
      const transactions = [
        ...advances.filter((row) => row.advance_date >= week.startDate && row.advance_date <= week.endDate)
          .map((row) => ({ ...row, value: 'Total Advances (INR)', name: row.labourer_name || row.labourers?.name || '' })),
        ...payments.filter((row) =>
          (row.week_start || getSundayToSaturdayWeek(row.payment_date).startDate) === week.startDate
        )
          .map((row) => ({ ...row, value: 'Total Paid (INR)', name: row.labourer_name || row.labourers?.name || '' })),
      ];
      for (const transaction of transactions) {
        const key = transaction.labourer_id
          ? `id:${transaction.labourer_id}`
          : `name:${transaction.name.trim().toLowerCase()}`;
        const item = grouped.get(key) || {
          key,
          'Labour Name': transaction.name || 'Unknown',
          'Land(s)': '',
          'Present Days': 0,
          'Absent Days': 0,
          'Half Days': 0,
          'Leave Days': 0,
          'Earned Salary (INR)': 0,
          'Total Advances (INR)': 0,
          'Total Paid (INR)': 0,
          _lands: new Set(),
          _days: {},
        };
        item[transaction.value] += Number(transaction.amount || 0);
        grouped.set(key, item);
      }
      return [...grouped.values()].map((item) => {
        const output = {
          'Labour Name': item['Labour Name'],
          'Land(s)': [...item._lands].join(', '),
          'Present Days': item['Present Days'],
          'Absent Days': item['Absent Days'],
          'Half Days': item['Half Days'],
          'Leave Days': item['Leave Days'],
          'Total Advances (INR)': roundCurrency(item['Total Advances (INR)']),
          'Total Paid (INR)': roundCurrency(item['Total Paid (INR)']),
        };
        for (const day of week.days) output[`${day.shortDay} ${day.display}`] = (item._days[day.date] || []).join(' | ') || '—';
        output['Earned Salary (INR)'] = roundCurrency(item['Earned Salary (INR)']);
        output['Remaining Balance (INR)'] = roundCurrency(
          output['Earned Salary (INR)'] - output['Total Advances (INR)'] - output['Total Paid (INR)']
        );
        return output;
      });
    }
    if (reportType === 'land' || reportType === 'combined' || reportType === 'monthly') {
      return expensesByLand.map((row) => ({
        'Land Name': row.name,
        Location: row.location,
        'Attendance Entries': row.entries,
        'Labour Expense (INR)': row.expense,
      }));
    }
    if (reportType === 'individual') {
      const attendanceRows = matchingEntries.map((row) => ({
        Date: row.attendance_date,
        Type: 'Attendance',
        'Labour Name': row.labourer_name || row.labourers?.name || '',
        Land: row.land_name || row.lands?.name || '',
        Attendance: row.status,
        'Work Description': row.work_performed || '',
        'Earned (INR)': Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot)),
        'Transaction Amount (INR)': '',
        Method: '',
        Notes: row.notes || '',
      }));
      const paymentRows = individualTransactions.payments.map((row) => ({
        Date: row.payment_date,
        Type: 'Salary Payment',
        'Labour Name': row.labourer_name || row.labourers?.name || '',
        Land: '',
        Attendance: '',
        'Work Description': '',
        'Earned (INR)': '',
        'Transaction Amount (INR)': Number(row.amount),
        Method: row.payment_method,
        Notes: row.notes || '',
      }));
      const advanceRows = individualTransactions.advances.map((row) => ({
        Date: row.advance_date,
        Type: 'Advance',
        'Labour Name': row.labourer_name || row.labourers?.name || '',
        Land: row.land_name || '',
        Attendance: '',
        'Work Description': '',
        'Earned (INR)': '',
        'Transaction Amount (INR)': Number(row.amount),
        Method: row.payment_method,
        Notes: row.notes || '',
      }));
      return [...attendanceRows, ...paymentRows, ...advanceRows].sort((a, b) => b.Date.localeCompare(a.Date));
    }
    return matchingEntries.map((row) => ({
      Date: row.attendance_date,
      'Labour Name': row.labourer_name || row.labourers?.name || '',
      'Land Name': row.land_name || row.lands?.name || '',
      Attendance: row.status,
      'Work Description': row.work_performed || '',
      'Daily Salary (INR)': Number(row.daily_salary_snapshot),
      'Earned Salary (INR)': Number(row.earned_salary ?? calculateAttendanceSalary(row.status, row.daily_salary_snapshot)),
      Notes: row.notes || '',
    }));
  }, [reportType, referenceDate, matchingEntries, expensesByLand, payments, advances, individualTransactions]);

  const exportRows = reportRows.map((row) => Object.fromEntries(
    Object.entries(row).filter(([key]) => !key.startsWith('_'))
  ));

  const title = REPORTS.find((item) => item.value === reportType)?.label || 'Labour Report';
  const doExportPDF = () => {
    const columns = exportRows.length ? Object.keys(exportRows[0]) : ['No report data'];
    const rows = exportRows.map((row) => columns.map((column) =>
      typeof row[column] === 'number' && column.toLowerCase().includes('inr')
        ? formatCurrencyPDF(row[column])
        : String(row[column] ?? '')
    ));
    exportTableToPDF({
      title: `Cardamom Estate - ${title}`,
      subtitle: `${range.label} | Labour expense: ${formatCurrency(totalExpense)}`,
      columns,
      rows,
      filename: `${reportType}-labour-report-${reportType === 'individual' ? toISODate() : range.start}.pdf`,
    });
    toast.success('PDF report downloaded.');
  };

  const doExportExcel = () => {
    exportRowsToExcel({
      sheetName: title.slice(0, 31),
      rows: exportRows,
      filename: `${reportType}-labour-report-${reportType === 'individual' ? toISODate() : range.start}.xlsx`,
    });
    toast.success('Excel report downloaded.');
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-header-text">
          <h2>{translateUI("Reports")}</h2>
          <p>{translateUI("Daily, Sunday–Saturday weekly, monthly, land-wise, and combined estate reports.")}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary" onClick={doExportPDF} disabled={loading}><Download size={15} />{translateUI(" PDF")}</button>
          <button type="button" className="btn btn-primary" onClick={doExportExcel} disabled={loading}><FileSpreadsheet size={15} />{translateUI(" Excel")}</button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
          <div className="form-group">
            <label className="form-label">{translateUI("Report Type")}</label>
            <select className="form-control" value={reportType} onChange={(event) => setReportType(event.target.value)}>{REPORTS.map((item) => <option key={item.value} value={item.value}>{translateUI(item.label)}</option>)}</select>
          </div>
          {reportType === 'individual' && (
            <>
              <div className="form-group"><label className="form-label">{translateUI("Labour Name")}</label><input className="form-control" list="report-labour-suggestions" value={individualName} onChange={(event) => setIndividualName(event.target.value)} /><datalist id="report-labour-suggestions">{Array.from(new Set(attendance.map((row) => row.labourer_name || row.labourers?.name).filter(Boolean))).map((name) => <option key={name} value={name} />)}</datalist></div>
              <div className="form-group"><label className="form-label">{translateUI("From")}</label><input type="date" className="form-control" value={individualFrom} onChange={(event) => setIndividualFrom(event.target.value)} /></div>
              <div className="form-group"><label className="form-label">{translateUI("To")}</label><input type="date" className="form-control" value={individualTo} onChange={(event) => setIndividualTo(event.target.value)} /></div>
            </>
          )}
          {reportType === 'land' && (
            <div className="form-group"><label className="form-label">{translateUI("Land Report Period")}</label><select className="form-control" value={landPeriod} onChange={(event) => setLandPeriod(event.target.value)}><option value="weekly">{translateUI("Weekly (Sunday–Saturday)")}</option><option value="monthly">{translateUI("Monthly")}</option></select></div>
          )}
          {reportType === 'combined' && (
            <div className="form-group"><label className="form-label">{translateUI("Combined Report Period")}</label><select className="form-control" value={combinedPeriod} onChange={(event) => setCombinedPeriod(event.target.value)}><option value="daily">{translateUI("Daily")}</option><option value="weekly">{translateUI("Weekly (Sunday–Saturday)")}</option><option value="monthly">{translateUI("Monthly")}</option></select></div>
          )}
          {reportType !== 'individual' && (reportType === 'monthly' || (reportType === 'land' && landPeriod === 'monthly') || (reportType === 'combined' && combinedPeriod === 'monthly')) ? (
            <div className="form-group"><label className="form-label">{translateUI("Month")}</label><input type="month" className="form-control" value={month} onChange={(event) => setMonth(event.target.value)} /></div>
          ) : reportType !== 'individual' ? (
            <div className="form-group"><label className="form-label">{reportType === 'weekly' || reportType === 'land' || (reportType === 'combined' && combinedPeriod === 'weekly') ? translateUI("Choose any week date") : translateUI("Date")}</label><input type="date" className="form-control" value={referenceDate} onChange={(event) => setReferenceDate(event.target.value)} /></div>
          ) : null}
          {(reportType === 'land' || reportType === 'monthly') && (
            <div className="form-group"><label className="form-label">{translateUI("Land Filter")}</label><select className="form-control" value={landFilter} onChange={(event) => setLandFilter(event.target.value)}><option value="All">{translateUI("All Lands")}</option>{lands.map((land) => <option key={land.id} value={land.id}>{land.name}</option>)}<option value="Unassigned">{translateUI("Unassigned / Manual land names")}</option></select></div>
          )}
          {reportType !== 'individual' && <div className="form-group"><span className="form-label">{translateUI("Period")}</span><strong>{range.start}{translateUI(" – ")}{range.end}</strong></div>}
        </div>
      </div>

      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card"><div><div className="stat-label">{reportType === 'individual' ? translateUI("Attendance Earnings") : translateUI("Labour Expense")}</div><div className="stat-value">{formatCurrency(totalExpense)}</div></div><div className="stat-icon stat-icon-green"><FileText size={21} /></div></div>
        <div className="stat-card"><div><div className="stat-label">{translateUI("Attendance Entries")}</div><div className="stat-value">{matchingEntries.length}</div></div></div>
        <div className="stat-card"><div><div className="stat-label">{translateUI("Present / Half Day")}</div><div className="stat-value">{matchingEntries.filter((row) => row.status === 'Present').length}{translateUI(" / ")}{matchingEntries.filter((row) => row.status === 'Half Day').length}</div></div></div>
        <div className="stat-card"><div><div className="stat-label">{reportType === 'individual' ? translateUI("Advances / Paid") : translateUI("Lands with Entries")}</div><div className="stat-value">{reportType === 'individual' ? `${formatCurrency(individualTransactions.totalAdvances)} / ${formatCurrency(individualTransactions.totalPaid)}` : expensesByLand.length}</div></div></div>
        {reportType === 'individual' && <div className="stat-card"><div><div className="stat-label">{translateUI("Remaining Balance")}</div><div className="stat-value">{formatCurrency(totalExpense - individualTransactions.totalAdvances - individualTransactions.totalPaid)}</div></div></div>}
      </div>

      <div className="card">
        <div className="card-header"><div><h3 className="card-title">{translateUI(title)}</h3><p className="card-subtitle">{reportType === 'individual' ? `${range.label} • ${individualFrom || 'From earliest'} to ${individualTo || 'Today'}` : `${range.start} to ${range.end}`}{translateUI(" • ")}{exportRows.length}{translateUI(" rows")}</p></div></div>
        {loading ? <LoadingSpinner label="Preparing report..." /> : exportRows.length === 0 ? (
          <div className="empty-state"><h3>{translateUI("No records in this period")}</h3><p>{translateUI("Try another date range or add attendance entries.")}</p></div>
        ) : reportType === 'weekly' ? (
          <div className="table-responsive">
            <table className="data-table">
              <thead><tr>{Object.keys(exportRows[0]).map((key) => <th key={key}>{translateUI(key)}</th>)}</tr></thead>
              <tbody>{exportRows.map((row, index) => <tr key={`${row['Labour Name']}-${index}`}>{Object.entries(row).map(([key, value]) => <td key={key}>{key.includes('(INR)') ? formatCurrency(value) : key === 'Status' ? translateExact(value) : value}</td>)}</tr>)}</tbody>
              <tfoot><tr><td colSpan={Object.keys(exportRows[0]).length - 1}>{translateUI("Combined weekly remaining balance")}</td><td>{formatCurrency(reportRows.reduce((sum, row) => sum + Number(row['Remaining Balance (INR)'] || 0), 0))}</td></tr></tfoot>
            </table>
          </div>
        ) : reportType === 'land' || reportType === 'combined' || reportType === 'monthly' ? (
          <div className="table-responsive">
            <table className="data-table">
              <thead><tr><th>{translateUI("Land")}</th><th>{translateUI("Location")}</th><th className="text-right">{translateUI("Entries")}</th><th className="text-right">{translateUI("Expense")}</th></tr></thead>
              <tbody>{expensesByLand.map((row) => <tr key={`${row.name}-${row.location}`}><td>{row.name}</td><td>{row.location || '-'}</td><td className="text-right">{row.entries}</td><td className="text-right">{formatCurrency(row.expense)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={3}>{translateUI("Combined Estate Expense")}</td><td className="text-right">{formatCurrency(totalExpense)}</td></tr></tfoot>
            </table>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead><tr>{Object.keys(exportRows[0]).map((key) => <th key={key}>{translateUI(key)}</th>)}</tr></thead>
              <tbody>{exportRows.map((row, index) => <tr key={`${row.Date}-${index}`}>{Object.entries(row).map(([key, value]) => <td key={key}>{key.includes('(INR)') && value !== '' ? formatCurrency(value) : key === 'Status' ? translateExact(value) : value}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
