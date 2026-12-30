const STATE_CODES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN',
  'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
  'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY',
  'RJ', 'SK', 'TG', 'TN', 'TR', 'TS', 'UA', 'UK', 'UP', 'WB'
]);

export function normalizeAndValidatePlate(raw) {
  const compact = String(raw || '').toUpperCase().replace(/[\s-]+/g, '');
  const bhMatch = compact.match(/^(\d{2})BH(?!0000)(\d{4})([A-Z]{1,2})$/);
  if (bhMatch) return `${bhMatch[1]} BH ${bhMatch[2]} ${bhMatch[3]}`;

  const stateMatch = compact.match(/^([A-Z]{2})(0[1-9]|[1-9]\d?)([A-Z]{1,3})(?!0000)(\d{4})$/);
  if (!stateMatch || !STATE_CODES.has(stateMatch[1])) return null;
  if (stateMatch[2].length === 1 && stateMatch[1] !== 'DL') return null;
  return `${stateMatch[1]} ${stateMatch[2]} ${stateMatch[3]} ${stateMatch[4]}`;
}

export function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(iso) {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? `Today, ${formatTime(iso)}`
    : d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function vehicleTypeShort(type) {
  if (type === 'two') return '2W';
  if (type === 'four') return '4W';
  return 'ANY';
}

export function vehicleTypeLabel(type) {
  if (type === 'two') return 'Two-wheeler';
  if (type === 'four') return 'Four-wheeler';
  return '2W & 4W compatible';
}

export function statusShort(status, isMine) {
  if (isMine) return 'MINE';
  if (status === 'available') return 'AVL';
  if (status === 'occupied') return 'OCC';
  if (status === 'reserved') return 'RES';
  return 'MNT';
}

export function exitSourceLabel(exitSource) {
  if (exitSource === 'camera_auto') return 'Camera Auto-Exit';
  if (exitSource === 'manager_confirmed') return 'Manager Confirmed';
  if (exitSource === 'driver') return 'Driver Checkout';
  return '—';
}
