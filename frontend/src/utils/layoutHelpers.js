export function computeDraftDistanceMeters(lot, row, col) {
  const base = Number(lot.baseMeters ?? 18);
  const rowStep = Number(lot.rowStepMeters ?? 16);
  const colStep = Number(lot.colStepMeters ?? 6);
  const eRow = Number(lot.entrance?.row ?? 0);
  const eCol = Number(lot.entrance?.col ?? 0);
  return Math.max(1, Math.round(base + Math.abs(row - eRow) * rowStep + Math.abs(col - eCol) * colStep));
}
