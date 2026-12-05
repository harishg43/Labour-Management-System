import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatCurrencyPDF } from './formatters';
import { formatDisplayDate, formatMonthYear } from './dateUtils';

/**
 * Export Weekly Report (Sunday - Saturday) to PDF.
 */
export function exportWeeklyReportPDF({
  plantationName = 'Cardamom Plantation Estate',
  week,
  rows = [],
  totals = {},
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFillColor(22, 101, 52);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(plantationName, 32, 28);

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Weekly Labour Attendance & Salary Report (Sunday ${week.startDisplay} - Saturday ${week.endDisplay})`,
    32,
    48
  );

  doc.setTextColor(55, 65, 81);
  doc.setFontSize(9);
  doc.text(`Generated on: ${new Date().toLocaleString('en-IN')}`, 32, 86);

  const summaryBody = rows.map((r) => [
    r.labour_code || '-',
    r.name,
    String(r.present),
    String(r.absent),
    String(r.halfDay),
    ...week.days.map((d) => {
      const cell = r.dailyMap?.[d.date];
      if (!cell) return '-';
      const shortStatus =
        cell.status === 'Present' ? 'P' : cell.status === 'Half Day' ? 'HD' : 'A';
      return `${shortStatus}\n${cell.work_performed || ''}`;
    }),
    formatCurrencyPDF(r.totalEarned),
    formatCurrencyPDF(r.weekAdvances),
    formatCurrencyPDF(r.weekPaid),
    formatCurrencyPDF(r.remainingInWeek),
  ]);

  summaryBody.push([
    '',
    'TOTAL',
    String(totals.present || 0),
    String(totals.absent || 0),
    String(totals.halfDay || 0),
    ...week.days.map(() => ''),
    formatCurrencyPDF(totals.totalEarned || 0),
    formatCurrencyPDF(totals.weekAdvances || 0),
    formatCurrencyPDF(totals.weekPaid || 0),
    formatCurrencyPDF(totals.remainingInWeek || 0),
  ]);

  autoTable(doc, {
    startY: 98,
    head: [
      [
        'ID',
        'Labour Name',
        'P',
        'A',
        'HD',
        ...week.days.map((d) => `${d.shortDay}\n${d.shortDisplay}`),
        'Total Salary',
        'Advances',
        'Paid',
        'Remaining',
      ],
    ],
    body: summaryBody,
    styles: {
      fontSize: 7.5,
      cellPadding: 4,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [21, 128, 61],
      textColor: 255,
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 48 },
      1: { cellWidth: 78, fontStyle: 'bold' },
      2: { halign: 'center', cellWidth: 24 },
      3: { halign: 'center', cellWidth: 24 },
      4: { halign: 'center', cellWidth: 26 },
    },
    didParseCell(data) {
      if (data.row.index === summaryBody.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [236, 253, 245];
      }
    },
  });

  doc.save(`weekly-report-${week.startDate}-to-${week.endDate}.pdf`);
}

/**
 * Export Weekly Report (Sunday - Saturday) to Excel (.xlsx).
 */
export function exportWeeklyReportExcel({ week, rows = [], totals = {} }) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Weekly Salary Summary
  const summaryRows = rows.map((r) => ({
    'Labour ID': r.labour_code || '',
    'Labour Name': r.name,
    'Mobile': r.mobile || '',
    'Present': r.present,
    'Absent': r.absent,
    'Half Day': r.halfDay,
    'Total Salary Earned (INR)': r.totalEarned,
    'Week Advances (INR)': r.weekAdvances,
    'Week Paid (INR)': r.weekPaid,
    'Remaining Salary (INR)': r.remainingInWeek,
  }));

  summaryRows.push({
    'Labour ID': '',
    'Labour Name': 'TOTAL',
    'Mobile': '',
    'Present': totals.present || 0,
    'Absent': totals.absent || 0,
    'Half Day': totals.halfDay || 0,
    'Total Salary Earned (INR)': totals.totalEarned || 0,
    'Week Advances (INR)': totals.weekAdvances || 0,
    'Week Paid (INR)': totals.weekPaid || 0,
    'Remaining Salary (INR)': totals.remainingInWeek || 0,
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Weekly Summary');

  // Sheet 2: Day-by-Day Attendance & Work Performed (Sun - Sat)
  const dailyRows = [];
  for (const r of rows) {
    const rowObj = {
      'Labour ID': r.labour_code || '',
      'Labour Name': r.name,
    };
    for (const d of week.days) {
      const cell = r.dailyMap?.[d.date];
      rowObj[`${d.shortDay} (${d.display})`] = cell
        ? `${cell.status} - ${cell.work_performed} (${formatCurrencyPDF(cell.earned_salary)})`
        : 'Not Recorded';
    }
    dailyRows.push(rowObj);
  }
  const wsDaily = XLSX.utils.json_to_sheet(dailyRows);
  XLSX.utils.book_append_sheet(wb, wsDaily, 'Daily Breakdown');

  XLSX.writeFile(wb, `weekly-report-${week.startDate}-to-${week.endDate}.xlsx`);
}

/**
 * Export Individual Labourer Report to PDF.
 */
export function exportIndividualReportPDF({
  plantationName = 'Cardamom Plantation Estate',
  labourer,
  ledger,
  attendance = [],
  weeklyHistory = [],
  monthlySummary = [],
  payments = [],
  advances = [],
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFillColor(22, 101, 52);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 72, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(`${plantationName} - Individual Labour Report`, 32, 30);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(`${labourer.name} (${labourer.labour_code}) | Mobile: ${labourer.mobile}`, 32, 52);

  autoTable(doc, {
    startY: 88,
    head: [['Field', 'Value', 'Financial Summary', 'Amount']],
    body: [
      ['Labour ID', labourer.labour_code, 'Total Salary Earned', formatCurrencyPDF(ledger.totalEarned)],
      ['Status', labourer.status, 'Total Salary Paid', formatCurrencyPDF(ledger.totalPaid)],
      ['Daily Salary', formatCurrencyPDF(labourer.daily_salary), 'Total Advances', formatCurrencyPDF(ledger.totalAdvances)],
      ['Joining Date', formatDisplayDate(labourer.joining_date), 'Pending / Remaining Salary', formatCurrencyPDF(ledger.remainingSalary)],
      ['Address', labourer.address || '-', 'Present / Half / Absent', `${ledger.present} / ${ledger.halfDay} / ${ledger.absent}`],
    ],
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [21, 128, 61], textColor: 255 },
  });

  if (weeklyHistory.length > 0) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 18,
      head: [['Week (Sun - Sat)', 'Present', 'Absent', 'Half Day', 'Earned', 'Advances', 'Paid', 'Remaining']],
      body: weeklyHistory.map((w) => [
        `${w.startDisplay} - ${w.endDisplay}`,
        String(w.present),
        String(w.absent),
        String(w.halfDay),
        formatCurrencyPDF(w.totalEarned),
        formatCurrencyPDF(w.weekAdvances),
        formatCurrencyPDF(w.weekPaid),
        formatCurrencyPDF(w.remaining),
      ]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [22, 101, 52], textColor: 255 },
    });
  }

  if (monthlySummary.length > 0) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 18,
      head: [['Month', 'Present', 'Half Day', 'Absent', 'Total Earned']],
      body: monthlySummary.map((m) => [
        formatMonthYear(m.month, 'en-IN'),
        String(m.present),
        String(m.halfDay),
        String(m.absent),
        formatCurrencyPDF(m.totalEarned),
      ]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [22, 101, 52], textColor: 255 },
    });
  }

  if (attendance.length > 0) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 18,
      head: [['Date', 'Status', 'Work Performed', 'Daily Rate', 'Earned', 'Notes']],
      body: attendance.slice(0, 100).map((a) => [
        formatDisplayDate(a.attendance_date),
        a.status,
        a.work_performed,
        formatCurrencyPDF(a.daily_salary_snapshot),
        formatCurrencyPDF(a.earned_salary),
        a.notes || '-',
      ]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [22, 101, 52], textColor: 255 },
    });
  }

  if (payments.length > 0 || advances.length > 0) {
    const transactions = [
      ...payments.map((p) => ({
        date: p.payment_date,
        type: 'Salary Payment',
        method: p.payment_method,
        amount: p.amount,
        notes: p.notes || '-',
      })),
      ...advances.map((a) => ({
        date: a.advance_date,
        type: 'Advance',
        method: a.payment_method,
        amount: a.amount,
        notes: a.notes || '-',
      })),
    ].sort((a, b) => (b.date > a.date ? 1 : -1));

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 18,
      head: [['Date', 'Transaction Type', 'Method', 'Amount', 'Notes']],
      body: transactions.map((t) => [
        formatDisplayDate(t.date),
        t.type,
        t.method,
        formatCurrencyPDF(t.amount),
        t.notes,
      ]),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [22, 101, 52], textColor: 255 },
    });
  }

  doc.save(`labour-report-${labourer.labour_code}-${labourer.name.replace(/\s+/g, '_')}.pdf`);
}

/**
 * Export Individual Labourer Report to Excel (.xlsx).
 */
export function exportIndividualReportExcel({
  labourer,
  ledger,
  attendance = [],
  weeklyHistory = [],
  monthlySummary = [],
  payments = [],
  advances = [],
}) {
  const wb = XLSX.utils.book_new();

  const profileSheet = XLSX.utils.json_to_sheet([
    {
      'Labour ID': labourer.labour_code,
      Name: labourer.name,
      Mobile: labourer.mobile,
      Address: labourer.address,
      'Daily Salary (INR)': labourer.daily_salary,
      'Joining Date': formatDisplayDate(labourer.joining_date),
      Status: labourer.status,
      'Present Days': ledger.present,
      'Half Days': ledger.halfDay,
      'Absent Days': ledger.absent,
      'Total Earned (INR)': ledger.totalEarned,
      'Total Paid (INR)': ledger.totalPaid,
      'Total Advances (INR)': ledger.totalAdvances,
      'Remaining / Pending (INR)': ledger.remainingSalary,
    },
  ]);
  XLSX.utils.book_append_sheet(wb, profileSheet, 'Summary');

  const attSheet = XLSX.utils.json_to_sheet(
    attendance.map((a) => ({
      Date: formatDisplayDate(a.attendance_date),
      Status: a.status,
      'Work Performed': a.work_performed,
      'Daily Rate (INR)': Number(a.daily_salary_snapshot),
      'Earned Salary (INR)': Number(a.earned_salary),
      Notes: a.notes || '',
    }))
  );
  XLSX.utils.book_append_sheet(wb, attSheet, 'Attendance History');

  const weeklySheet = XLSX.utils.json_to_sheet(
    weeklyHistory.map((w) => ({
      'Week Start (Sun)': w.startDisplay,
      'Week End (Sat)': w.endDisplay,
      Present: w.present,
      Absent: w.absent,
      'Half Day': w.halfDay,
      'Earned (INR)': w.totalEarned,
      'Advances (INR)': w.weekAdvances,
      'Paid (INR)': w.weekPaid,
      'Remaining (INR)': w.remaining,
    }))
  );
  XLSX.utils.book_append_sheet(wb, weeklySheet, 'Weekly Reports');

  const monthlySheet = XLSX.utils.json_to_sheet(
    monthlySummary.map((m) => ({
      Month: formatMonthYear(m.month, 'en-IN'),
      Present: m.present,
      'Half Day': m.halfDay,
      Absent: m.absent,
      'Earned (INR)': m.totalEarned,
    }))
  );
  XLSX.utils.book_append_sheet(wb, monthlySheet, 'Monthly Summary');

  const paySheet = XLSX.utils.json_to_sheet(
    payments.map((p) => ({
      Date: formatDisplayDate(p.payment_date),
      'Amount (INR)': Number(p.amount),
      Method: p.payment_method,
      Notes: p.notes || '',
    }))
  );
  XLSX.utils.book_append_sheet(wb, paySheet, 'Salary Payments');

  const advSheet = XLSX.utils.json_to_sheet(
    advances.map((a) => ({
      Date: formatDisplayDate(a.advance_date),
      'Amount (INR)': Number(a.amount),
      Method: a.payment_method,
      Notes: a.notes || '',
    }))
  );
  XLSX.utils.book_append_sheet(wb, advSheet, 'Advances');

  XLSX.writeFile(wb, `labour-report-${labourer.labour_code}.xlsx`);
}

/**
 * Generic table export to PDF (used for Salary Payments & Advances logs).
 */
export function exportTableToPDF({ title, subtitle, columns, rows, filename }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFillColor(22, 101, 52);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 32, 28);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle || '', 32, 47);

  autoTable(doc, {
    startY: 82,
    head: [columns],
    body: rows,
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [21, 128, 61], textColor: 255 },
  });

  doc.save(filename);
}

/**
 * Generic JSON array export to Excel.
 */
export function exportRowsToExcel({ sheetName = 'Report', rows = [], filename }) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename);
}

export function exportSalaryPaymentReceiptPDF({
  payment,
  labourerName,
  week,
  earned,
  advances,
  previouslyPaid,
  remaining,
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a5' });
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(22, 101, 52);
  doc.rect(0, 0, pageWidth, 82, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Salary Payment Receipt', 28, 36);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Cardamom Estate Labour Management', 28, 58);

  doc.setTextColor(31, 41, 55);
  autoTable(doc, {
    startY: 100,
    theme: 'grid',
    head: [['Payment Details', 'Value']],
    body: [
      ['Labour Name', labourerName],
      ['Payment Date', formatDisplayDate(payment.payment_date)],
      ['Salary Week (Sunday–Saturday)', `${week.startDisplay} – ${week.endDisplay}`],
      ['Payment Method', payment.payment_method],
      ['Amount Paid', formatCurrencyPDF(payment.amount)],
      ['Weekly Earnings', formatCurrencyPDF(earned)],
      ['Advances Deducted', formatCurrencyPDF(advances)],
      ['Previously Paid This Week', formatCurrencyPDF(previouslyPaid)],
      ['Remaining Balance', formatCurrencyPDF(remaining)],
      ['Notes', payment.notes || '-'],
    ],
    styles: { fontSize: 9, cellPadding: 7 },
    headStyles: { fillColor: [21, 128, 61], textColor: 255 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 150 } },
  });
  doc.setFontSize(8);
  doc.setTextColor(107, 125, 115);
  doc.text(`Generated ${new Date().toLocaleString('en-IN')}`, 28, doc.lastAutoTable.finalY + 24);
  const safeName = (labourerName || 'labourer').trim().replace(/[^a-z0-9_-]+/gi, '_');
  doc.save(`salary-receipt-${safeName}-${payment.payment_date}.pdf`);
}
