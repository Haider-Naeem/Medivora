// src/utils/dateUtils.js
// Unified Left-to-Right Date Formatting: DD-MMM-YYYY (e.g., 26-Dec-2026)

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Format any date string/Date into strict left-to-right "DD-MMM-YYYY" (e.g., "26-Dec-2026").
 * Accepts "YYYY-MM-DD", ISO timestamps, "DD-MM-YYYY", "DD/MM/YYYY", or Date objects.
 */
export function formatDateDDMMMYYYY(rawDate) {
  if (!rawDate) return '—';

  if (rawDate instanceof Date) {
    if (isNaN(rawDate.getTime())) return '—';
    const dd = String(rawDate.getDate()).padStart(2, '0');
    const mmm = SHORT_MONTHS[rawDate.getMonth()];
    const yyyy = rawDate.getFullYear();
    return `${dd}-${mmm}-${yyyy}`;
  }

  const str = String(rawDate).trim();
  if (!str) return '—';

  // YYYY-MM-DD or ISO YYYY-MM-DDTHH:mm...
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mIdx = parseInt(isoMatch[2], 10) - 1;
    const dd = isoMatch[3].padStart(2, '0');
    if (mIdx >= 0 && mIdx <= 11) {
      return `${dd}-${SHORT_MONTHS[mIdx]}-${yyyy}`;
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mIdx = parseInt(dmyMatch[2], 10) - 1;
    const yyyy = dmyMatch[3];
    if (mIdx >= 0 && mIdx <= 11) {
      return `${dd}-${SHORT_MONTHS[mIdx]}-${yyyy}`;
    }
  }

  // Fallback Date parse
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mmm = SHORT_MONTHS[parsed.getMonth()];
    const yyyy = parsed.getFullYear();
    return `${dd}-${mmm}-${yyyy}`;
  }

  return str;
}

/**
 * Auto-format Pakistan CNIC as XXXXX-XXXXXXX-X (digits only, max 13 digits).
 */
export function formatCNIC(rawValue) {
  const digits = String(rawValue || '').replace(/\D/g, '').slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

/**
 * Auto-format Pakistan mobile number as 03XX-XXXXXXX (digits only, max 11 digits).
 */
export function formatPKPhone(rawValue) {
  const digits = String(rawValue || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 4) return digits;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}
