import mongoose from 'mongoose';

const STATE_CODES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN',
  'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
  'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY',
  'RJ', 'SK', 'TG', 'TN', 'TR', 'TS', 'UA', 'UK', 'UP', 'WB'
]);

/**
 * Validates Indian RTO (e.g., KA 03 MN 4521, DL 1C AA 1234) and Bharat (23 BH 1234 AB) plates.
 * Returns normalized uppercase spaced string, or null if invalid.
 */
export function normalizeAndValidatePlate(raw) {
  const compact = String(raw || '').toUpperCase().replace(/[\s-]+/g, '');
  const bhMatch = compact.match(/^(\d{2})BH(?!0000)(\d{4})([A-Z]{1,2})$/);
  if (bhMatch) return `${bhMatch[1]} BH ${bhMatch[2]} ${bhMatch[3]}`;

  const stateMatch = compact.match(/^([A-Z]{2})(0[1-9]|[1-9]\d?)([A-Z]{1,3})(?!0000)(\d{4})$/);
  if (!stateMatch || !STATE_CODES.has(stateMatch[1])) return null;
  if (stateMatch[2].length === 1 && stateMatch[1] !== 'DL') return null;
  return `${stateMatch[1]} ${stateMatch[2]} ${stateMatch[3]} ${stateMatch[4]}`;
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

export function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

export function escapeCsvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

export function toCsv(headers, rows) {
  return [headers, ...rows].map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
}
