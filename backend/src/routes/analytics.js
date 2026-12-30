import express from 'express';
import { Lot } from '../models/Lot.js';
import { ParkingSpace } from '../models/ParkingSpace.js';
import { ParkingSession } from '../models/ParkingSession.js';
import { HttpError, requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { EMISSION_FACTORS, METHODOLOGY_DISCLAIMER, roundNum } from '../utils/emissions.js';
import { isValidObjectId } from '../utils/validation.js';

const router = express.Router();

function aggregateSessions(sessions) {
  const totals = {
    totalSessions: sessions.length,
    activeSessions: 0,
    smartDistanceKm: 0,
    traditionalDistanceKm: 0,
    distanceSavedKm: 0,
    fuelUsedL: 0,
    traditionalFuelL: 0,
    fuelSavedL: 0,
    co2Kg: 0,
    traditionalCo2Kg: 0,
    co2AvoidedKg: 0
  };
  for (const s of sessions) {
    if (s.status === 'active') totals.activeSessions += 1;
    totals.smartDistanceKm += s.smartDistanceKm;
    totals.traditionalDistanceKm += s.traditionalDistanceKm;
    totals.distanceSavedKm += s.distanceSavedKm;
    totals.fuelUsedL += s.fuelUsedL;
    totals.traditionalFuelL += s.traditionalFuelL;
    totals.fuelSavedL += s.fuelSavedL;
    totals.co2Kg += s.co2Kg;
    totals.traditionalCo2Kg += s.traditionalCo2Kg;
    totals.co2AvoidedKg += s.co2AvoidedKg;
  }
  const reductionPct = totals.traditionalDistanceKm > 0
    ? roundNum((totals.distanceSavedKm / totals.traditionalDistanceKm) * 100, 1)
    : 0;

  return {
    totalSessions: totals.totalSessions,
    activeSessions: totals.activeSessions,
    smartDistanceKm: roundNum(totals.smartDistanceKm, 3),
    traditionalDistanceKm: roundNum(totals.traditionalDistanceKm, 3),
    distanceSavedKm: roundNum(totals.distanceSavedKm, 3),
    fuelUsedL: roundNum(totals.fuelUsedL, 3),
    traditionalFuelL: roundNum(totals.traditionalFuelL, 3),
    fuelSavedL: roundNum(totals.fuelSavedL, 3),
    co2Kg: roundNum(totals.co2Kg, 3),
    traditionalCo2Kg: roundNum(totals.traditionalCo2Kg, 3),
    co2AvoidedKg: roundNum(totals.co2AvoidedKg, 3),
    reductionPct
  };
}

router.get(
  '/manager',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const ownedLots = await Lot.find({ managerId: req.user._id }).lean();
    let targetLotIds = ownedLots.map(l => l._id);

    if (req.query.lotId) {
      if (!isValidObjectId(req.query.lotId)) throw new HttpError(400, 'Invalid lotId.');
      const owns = targetLotIds.some(id => String(id) === req.query.lotId);
      if (!owns) throw new HttpError(403, 'You can only view analytics for lots you manage.');
      targetLotIds = [req.query.lotId];
    }

    const spaces = targetLotIds.length ? await ParkingSpace.find({ lotId: { $in: targetLotIds } }).lean() : [];
    const sessions = targetLotIds.length
      ? await ParkingSession.find({ lotId: { $in: targetLotIds } }).sort({ enteredAt: -1 }).lean()
      : [];

    const spaceCounts = {
      total: spaces.length,
      available: 0,
      occupied: 0,
      reserved: 0,
      maintenance: 0
    };
    for (const sp of spaces) {
      spaceCounts[sp.status] = (spaceCounts[sp.status] || 0) + 1;
    }
    const operationalCapacity = Math.max(0, spaceCounts.total - spaceCounts.maintenance);
    const occupancyPct = operationalCapacity > 0
      ? Math.round((spaceCounts.occupied / operationalCapacity) * 100)
      : 0;

    const todayStr = new Date().toDateString();
    const vehiclesToday = sessions.filter(s => new Date(s.enteredAt).toDateString() === todayStr).length;

    // Daily trend for chart
    const dailyMap = new Map();
    for (const s of [...sessions].reverse()) {
      const dayKey = new Date(s.enteredAt).toISOString().slice(0, 10);
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, { date: dayKey, arrivals: 0, fuelSavedL: 0, co2AvoidedKg: 0 });
      }
      const entry = dailyMap.get(dayKey);
      entry.arrivals += 1;
      entry.fuelSavedL = roundNum(entry.fuelSavedL + s.fuelSavedL, 3);
      entry.co2AvoidedKg = roundNum(entry.co2AvoidedKg + s.co2AvoidedKg, 3);
    }

    const impact = aggregateSessions(sessions);
    const recentActivity = sessions.slice(0, 8);

    res.json({
      spaceCounts,
      operationalCapacity,
      occupancyPct,
      vehiclesToday,
      impact,
      dailyTrend: [...dailyMap.values()],
      recentActivity,
      assumptions: {
        emissionFactors: EMISSION_FACTORS,
        disclaimer: METHODOLOGY_DISCLAIMER
      }
    });
  })
);

router.get(
  '/user',
  requireAuth,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const sessions = await ParkingSession.find({ userId: req.user._id }).sort({ enteredAt: -1 }).lean();
    const impact = aggregateSessions(sessions);
    res.json({
      impact,
      assumptions: {
        emissionFactors: EMISSION_FACTORS,
        disclaimer: METHODOLOGY_DISCLAIMER
      }
    });
  })
);

export default router;
