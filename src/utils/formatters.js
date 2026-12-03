/**
 * Formatting helpers for currency (INR ₹), mobile numbers, and text.
 */

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Format a numeric value as Indian Rupees (e.g. ₹3,850 or ₹3,850.50).
 * @param {number|string} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return inrFormatter.format(num);
}

/**
 * Plain currency string safe for PDF standard fonts (Helvetica doesn't include ₹ glyph).
 * @param {number|string} amount
 * @returns {string}
 */
export function formatCurrencyPDF(amount) {
  const num = Number(amount) || 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(num);
  return `Rs. ${formatted}`;
}

/**
 * Format date & time nicely for recent activity timestamps.
 * @param {string} isoTimestamp
 * @returns {string}
 */
export function formatDateTime(isoTimestamp) {
  if (!isoTimestamp) return '-';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
