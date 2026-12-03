import { describe, it, expect, vi } from 'vitest';
import {
  calculateAttendanceSalary,
  summarizeAttendance,
  calculateLabourSalaryLedger,
  getSalaryPaymentAmountError,
} from '../calculations';
import {
  getSundayToSaturdayWeek,
  formatDisplayDate,
  addDaysISO,
} from '../dateUtils';
import { formatCurrency, formatCurrencyPDF } from '../formatters';

vi.mock('xlsx', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    writeFile: vi.fn(),
  };
});

describe('Salary Calculation Business Rules', () => {
  it('accepts partial payments up to the outstanding salary and rejects invalid amounts', () => {
    expect(getSalaryPaymentAmountError(25, 100)).toBeNull();
    expect(getSalaryPaymentAmountError(100, 100)).toBeNull();
    expect(getSalaryPaymentAmountError(100.01, 100)).toBe(
      'Payment amount cannot exceed the outstanding salary balance.'
    );
    expect(getSalaryPaymentAmountError(0, 100)).toBe(
      'Please enter a payment amount greater than 0.'
    );
  });

  it('calculates Present (100%), Half Day (50%), and Absent (0) for daily salary ₹700', () => {
    expect(calculateAttendanceSalary('Present', 700)).toBe(700);
    expect(calculateAttendanceSalary('Half Day', 700)).toBe(350);
    expect(calculateAttendanceSalary('Absent', 700)).toBe(0);
  });

  it('handles decimal half-day wages accurately', () => {
    expect(calculateAttendanceSalary('Half Day', 555)).toBe(277.5);
  });

  it('does not accrue wages for Leave attendance', () => {
    expect(calculateAttendanceSalary('Leave', 700)).toBe(0);
  });

  it('computes weekly salary examples accurately (Ramesh = ₹3,850, Kumar = ₹4,200)', () => {
    const rameshAttendance = [
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Absent', daily_salary_snapshot: 700 },
      { status: 'Half Day', daily_salary_snapshot: 700 },
    ];
    const rameshSummary = summarizeAttendance(rameshAttendance);
    expect(rameshSummary.present).toBe(5);
    expect(rameshSummary.absent).toBe(1);
    expect(rameshSummary.halfDay).toBe(1);
    expect(rameshSummary.totalEarned).toBe(3850);

    const kumarAttendance = [
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Present', daily_salary_snapshot: 700 },
      { status: 'Absent', daily_salary_snapshot: 700 },
    ];
    const kumarSummary = summarizeAttendance(kumarAttendance);
    expect(kumarSummary.present).toBe(6);
    expect(kumarSummary.absent).toBe(1);
    expect(kumarSummary.halfDay).toBe(0);
    expect(kumarSummary.totalEarned).toBe(4200);
  });

  it('deducts advances and salary payments while preserving historical snapshots', () => {
    const attendance = [
      { status: 'Present', daily_salary_snapshot: 600, earned_salary: 600 },
      { status: 'Present', daily_salary_snapshot: 600, earned_salary: 600 },
      { status: 'Absent', daily_salary_snapshot: 800, earned_salary: 0 },
      { status: 'Half Day', daily_salary_snapshot: 800, earned_salary: 400 },
    ];
    const payments = [{ amount: 500 }];
    const advances = [{ amount: 300 }];

    const ledger = calculateLabourSalaryLedger(attendance, payments, advances);
    expect(ledger.totalEarned).toBe(1600);
    expect(ledger.totalAdvances).toBe(300);
    expect(ledger.totalPaid).toBe(500);
    expect(ledger.remainingSalary).toBe(800);
  });
});

describe('Sunday-to-Saturday Weekly Report Utilities', () => {
  it('snaps Monday 30/11/2026 to Sunday 29/11/2026 - Saturday 05/12/2026', () => {
    const week = getSundayToSaturdayWeek('2026-11-30');
    expect(week.startDate).toBe('2026-11-29');
    expect(week.endDate).toBe('2026-12-05');
    expect(week.startDisplay).toBe('29/11/2026');
    expect(week.endDisplay).toBe('05/12/2026');
    expect(week.days).toHaveLength(7);
    expect(week.days[0].fullDay).toBe('Sunday');
    expect(week.days[6].fullDay).toBe('Saturday');
  });

  it('keeps Sunday itself as the start of the week and Saturday as the end', () => {
    const onSunday = getSundayToSaturdayWeek('2026-11-29');
    expect(onSunday.startDate).toBe('2026-11-29');
    expect(onSunday.endDate).toBe('2026-12-05');

    const onSaturday = getSundayToSaturdayWeek('2026-12-05');
    expect(onSaturday.startDate).toBe('2026-11-29');
    expect(onSaturday.endDate).toBe('2026-12-05');
  });

  it('formats display dates as DD/MM/YYYY and steps weeks cleanly', () => {
    expect(formatDisplayDate('2026-11-29')).toBe('29/11/2026');
    expect(addDaysISO('2026-11-29', -7)).toBe('2026-11-22');
  });
});

describe('Currency & Export Formatters', () => {
  it('formats INR currency for UI and PDF', () => {
    expect(formatCurrency(3850)).toContain('3,850');
    expect(formatCurrencyPDF(3850)).toBe('Rs. 3,850');
  });

  it('generates PDF and Excel reports cleanly', async () => {
    const {
      exportWeeklyReportPDF,
      exportWeeklyReportExcel,
      exportSalaryPaymentReceiptPDF,
    } = await import(
      '../exportReports'
    );
    const XLSX = await import('xlsx');

    const week = getSundayToSaturdayWeek('2026-11-30');
    const rows = [
      {
        labour_code: 'CL-0001',
        name: 'Ramesh',
        mobile: '9876543210',
        present: 5,
        absent: 1,
        halfDay: 1,
        totalEarned: 3850,
        weekAdvances: 500,
        weekPaid: 3000,
        remainingInWeek: 350,
        dailyMap: {
          '2026-11-29': {
            status: 'Present',
            work_performed: 'Cardamom Harvesting',
            earned_salary: 700,
          },
        },
      },
    ];
    const totals = {
      present: 5,
      absent: 1,
      halfDay: 1,
      totalEarned: 3850,
      weekAdvances: 500,
      weekPaid: 3000,
      remainingInWeek: 350,
    };

    expect(() => exportWeeklyReportPDF({ week, rows, totals })).not.toThrow();
    expect(() => exportWeeklyReportExcel({ week, rows, totals })).not.toThrow();
    expect(() => exportSalaryPaymentReceiptPDF({
      payment: {
        payment_date: '2026-12-01',
        payment_method: 'Cash',
        amount: 3500,
        notes: '',
      },
      labourerName: 'Ramesh',
      week,
      earned: 3850,
      advances: 500,
      previouslyPaid: 0,
      remaining: -150,
    })).not.toThrow();
    expect(XLSX.writeFile).toHaveBeenCalledTimes(1);
  });
});
