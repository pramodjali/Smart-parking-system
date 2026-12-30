export const EMISSION_FACTORS = {
  petrol: 2.31,
  diesel: 2.68
};

export const METHODOLOGY_DISCLAIMER =
  'Estimated values calculated from modeled search distance, entered mileage, and documented fuel emission factors (petrol 2.31 kg/L, diesel 2.68 kg/L). Not direct tailpipe measurements.';

export function roundNum(value, digits = 4) {
  return Number(Number(value).toFixed(digits));
}

/**
 * Computes distance in meters from the lot's configured entrance coordinates to a space cell.
 */
export function computeDistanceMeters(lot, row, col) {
  const base = Number(lot.baseMeters ?? 18);
  const rowStep = Number(lot.rowStepMeters ?? 16);
  const colStep = Number(lot.colStepMeters ?? 6);
  const eRow = Number(lot.entrance?.row ?? 0);
  const eCol = Number(lot.entrance?.col ?? 0);
  return Math.max(1, Math.round(base + Math.abs(row - eRow) * rowStep + Math.abs(col - eCol) * colStep));
}

/**
 * Estimates search distance, fuel used, and CO2 impact for a parking session.
 */
export function calculateSessionMetrics({
  distanceMeters,
  occupiedBeforeEntry,
  totalCapacity,
  sessionSequenceIndex,
  fuelType,
  mileageKmPerL
}) {
  const safeCap = Math.max(1, totalCapacity);
  const crowding = Math.min(1, Math.max(0, occupiedBeforeEntry / safeCap));
  const smartDistanceKm = roundNum(distanceMeters / 1000, 4);
  const traditionalDistanceKm = roundNum(
    Math.max(smartDistanceKm + 0.075, 0.22 + crowding * 0.54 + ((sessionSequenceIndex % 5) * 0.025)),
    4
  );
  const distanceSavedKm = roundNum(Math.max(0, traditionalDistanceKm - smartDistanceKm), 4);
  const factor = EMISSION_FACTORS[fuelType] || EMISSION_FACTORS.petrol;

  const fuelUsedL = roundNum(smartDistanceKm / mileageKmPerL, 5);
  const traditionalFuelL = roundNum(traditionalDistanceKm / mileageKmPerL, 5);
  const fuelSavedL = roundNum(Math.max(0, traditionalFuelL - fuelUsedL), 5);

  const co2Kg = roundNum(fuelUsedL * factor, 5);
  const traditionalCo2Kg = roundNum(traditionalFuelL * factor, 5);
  const co2AvoidedKg = roundNum(Math.max(0, traditionalCo2Kg - co2Kg), 5);

  return {
    smartDistanceKm,
    traditionalDistanceKm,
    distanceSavedKm,
    fuelUsedL,
    traditionalFuelL,
    fuelSavedL,
    co2Kg,
    traditionalCo2Kg,
    co2AvoidedKg,
    emissionFactorKgPerL: factor
  };
}

/**
 * Computes illustrative simulation estimates and returns both assumptions and results.
 */
export function calculateSimulationMetrics({
  vehicleCount,
  occupancyPct,
  lotCapacity,
  avgMileageKmPerL = 15,
  fuelType = 'petrol',
  avgSmartKmFromLot = null
}) {
  const occ = occupancyPct / 100;
  const factor = EMISSION_FACTORS[fuelType] || EMISSION_FACTORS.petrol;
  const baseSmart = avgSmartKmFromLot ? Math.max(0.05, avgSmartKmFromLot * (1 + occ * 0.6)) : 0.19 + occ * 0.075;
  const traditionalAvgDistanceKm = roundNum(0.38 + occ * 0.48, 4);
  const smartAvgDistanceKm = roundNum(Math.min(baseSmart, traditionalAvgDistanceKm * 0.85), 4);

  const totalSmartDistanceKm = roundNum(smartAvgDistanceKm * vehicleCount, 4);
  const totalTraditionalDistanceKm = roundNum(traditionalAvgDistanceKm * vehicleCount, 4);
  const reductionPct = roundNum(
    ((traditionalAvgDistanceKm - smartAvgDistanceKm) / traditionalAvgDistanceKm) * 100,
    1
  );

  const smartFuelL = roundNum(totalSmartDistanceKm / avgMileageKmPerL, 4);
  const traditionalFuelL = roundNum(totalTraditionalDistanceKm / avgMileageKmPerL, 4);
  const fuelSavedL = roundNum(Math.max(0, traditionalFuelL - smartFuelL), 4);

  const smartCo2Kg = roundNum(smartFuelL * factor, 4);
  const traditionalCo2Kg = roundNum(traditionalFuelL * factor, 4);
  const co2AvoidedKg = roundNum(Math.max(0, traditionalCo2Kg - smartCo2Kg), 4);

  return {
    assumptions: {
      lotCapacity,
      avgMileageKmPerL,
      fuelType,
      emissionFactorKgPerL: factor,
      smartDistanceModel: avgSmartKmFromLot
        ? 'Mean distance of active lot spaces scaled by occupancy factor'
        : '0.19 km + 0.075 × occupancy',
      traditionalDistanceModel: '0.38 km + 0.48 × occupancy (illustrative unguided search baseline)',
      disclaimer: METHODOLOGY_DISCLAIMER
    },
    results: {
      smartAvgDistanceKm,
      traditionalAvgDistanceKm,
      totalSmartDistanceKm,
      totalTraditionalDistanceKm,
      reductionPct,
      smartFuelL,
      traditionalFuelL,
      fuelSavedL,
      smartCo2Kg,
      traditionalCo2Kg,
      co2AvoidedKg
    }
  };
}
