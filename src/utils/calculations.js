/**
 * Salary & Financial Calculations for Cardamom Labour Management System.
 *
 * Business rules:
 * - Present = 100% of daily salary
 * - Half Day = 50% of daily salary
 * - Absent = ₹0
 * - Remaining / Pending Salary = Total Earned - Total Advances - Total Salary Paid
 */

export const ATTENDANCE_STATUSES = ['Present', 'Half Day', 'Absent'];

export const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank Transfer'];
export const SALARY_PAYMENT_METHODS = ['GPay', 'Cash'];
export const PAYMENT_DONE_BY_OPTIONS = ['Me', 'Owner', 'Other Person'];

export const DEFAULT_WORK_CATEGORIES = [
  'Cardamom Harvesting',
  'Weed Removal',
  'Fertilizer Application',
  'Pesticide Application',
  'Plant Maintenance',
  'Cleaning',
  'Shade Tree Maintenance',
  'Other Work',
];

/**
 * Round currency to 2 decimal places safely.
 * @param {number} value
 * @returns {number}
 */
export function roundCurrency(value) {
  const num = Number(value) || 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function getSalaryPaymentAmountError(amount, outstandingBalance) {
  const paymentAmount = Number(amount);
  if (!Number.isFinite(paymentAmount) || roundCurrency(paymentAmount) <= 0) {
    return 'Please enter a payment amount greater than 0.';
  }
  if (roundCurrency(paymentAmount) > roundCurrency(Math.max(0, outstandingBalance))) {
    return 'Payment amount cannot exceed the outstanding salary balance.';
  }
  return null;
}

/**
 * Calculate earned salary for a single attendance record.
 * Present = 100%, Half Day = 50%, Absent = ₹0.
 *
 * @param {'Present'|'Absent'|'Half Day'} status
 * @param {number|string} dailySalary
 * @returns {number}
 */
export function calculateAttendanceSalary(status, dailySalary) {
  const rate = Math.max(0, Number(dailySalary) || 0);
  if (status === 'Present') {
    return roundCurrency(rate);
  }
  if (status === 'Half Day') {
    return roundCurrency(rate * 0.5);
  }
  return 0;
}

/**
 * Compute aggregate attendance stats and earned salary from attendance rows.
 * Uses stored `earned_salary` when present, falling back to `calculateAttendanceSalary`.
 *
 * @param {Array} attendanceRecords
 */
export function summarizeAttendance(attendanceRecords = []) {
  let present = 0;
  let absent = 0;
  let halfDay = 0;
  let totalEarned = 0;

  for (const row of attendanceRecords) {
    if (row.status === 'Present') present += 1;
    else if (row.status === 'Absent') absent += 1;
    else if (row.status === 'Half Day') halfDay += 1;

    const earned =
      row.earned_salary !== undefined && row.earned_salary !== null
        ? Number(row.earned_salary)
        : calculateAttendanceSalary(row.status, row.daily_salary_snapshot);
    totalEarned += earned;
  }

  return {
    present,
    absent,
    halfDay,
    totalDaysRecorded: attendanceRecords.length,
    totalEarned: roundCurrency(totalEarned),
  };
}

/**
 * Compute complete salary ledger for a labourer.
 * Remaining salary automatically deducts both advances and salary payments.
 *
 * @param {Array} attendanceRecords
 * @param {Array} salaryPayments
 * @param {Array} labourAdvances
 */
export function calculateLabourSalaryLedger(
  attendanceRecords = [],
  salaryPayments = [],
  labourAdvances = []
) {
  const attendanceSummary = summarizeAttendance(attendanceRecords);
  const totalPaid = roundCurrency(
    salaryPayments.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  );
  const totalAdvances = roundCurrency(
    labourAdvances.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  );
  const remainingSalary = roundCurrency(
    attendanceSummary.totalEarned - totalAdvances - totalPaid
  );

  return {
    ...attendanceSummary,
    totalPaid,
    totalAdvances,
    remainingSalary,
    pendingSalary: Math.max(0, remainingSalary),
  };
}
