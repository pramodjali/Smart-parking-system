import express from 'express';
import { Lot } from '../models/Lot.js';
import { ParkingSpace } from '../models/ParkingSpace.js';
import { SimulationRun } from '../models/SimulationRun.js';
import { HttpError, requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { calculateSimulationMetrics } from '../utils/emissions.js';
import { isValidObjectId, toCsv } from '../utils/validation.js';

const router = express.Router();

router.get(
  '/',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const runs = await SimulationRun.find({ managerId: req.user._id }).sort({ createdAt: -1 }).lean();

    if (req.query.format === 'csv') {
      const headers = [
        'Run Date',
        'Lot Model',
        'Lot Capacity',
        'Vehicles',
        'Occupancy %',
        'Fuel Type',
        'Mileage km/L',
        'Traditional Avg km',
        'Smart Avg km',
        'Reduction %',
        'Fuel Saved L',
        'CO2 Avoided kg',
        'Disclaimer'
      ];
      const rows = runs.map(r => [
        new Date(r.createdAt).toISOString(),
        r.lotNameSnapshot,
        r.assumptions.lotCapacity,
        r.vehicleCount,
        r.occupancyPct,
        r.assumptions.fuelType,
        r.assumptions.avgMileageKmPerL,
        r.results.traditionalAvgDistanceKm,
        r.results.smartAvgDistanceKm,
        r.results.reductionPct,
        r.results.fuelSavedL,
        r.results.co2AvoidedKg,
        r.assumptions.disclaimer
      ]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="ecopark-simulation-runs.csv"');
      return res.send(toCsv(headers, rows));
    }

    return res.json({ runs });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const vehicleCount = Number(req.body.vehicleCount);
    const occupancyPct = Number(req.body.occupancyPct);
    const avgMileageKmPerL = Number(req.body.avgMileageKmPerL ?? 15);
    const fuelType = req.body.fuelType || 'petrol';
    const lotId = req.body.lotId || null;

    if (!Number.isInteger(vehicleCount) || vehicleCount < 1 || vehicleCount > 1000) {
      throw new HttpError(400, 'Vehicle count must be an integer between 1 and 1000.');
    }
    if (Number.isNaN(occupancyPct) || occupancyPct < 1 || occupancyPct > 100) {
      throw new HttpError(400, 'Occupancy percentage must be between 1 and 100.');
    }
    if (Number.isNaN(avgMileageKmPerL) || avgMileageKmPerL < 1 || avgMileageKmPerL > 100) {
      throw new HttpError(400, 'Average mileage must be between 1 and 100 km/L.');
    }
    if (!['petrol', 'diesel'].includes(fuelType)) {
      throw new HttpError(400, 'Fuel type must be petrol or diesel.');
    }

    let lotCapacity = Number(req.body.lotCapacity || 20);
    let lotNameSnapshot = 'Custom Model';
    let avgSmartKmFromLot = null;

    if (lotId) {
      if (!isValidObjectId(lotId)) throw new HttpError(400, 'Invalid lotId.');
      const lot = await Lot.findById(lotId);
      if (!lot) throw new HttpError(404, 'Lot not found.');
      if (!lot.managerId.equals(req.user._id)) {
        throw new HttpError(403, 'You can only simulate lots that you manage.');
      }
      const spaces = await ParkingSpace.find({ lotId: lot._id, status: { $ne: 'maintenance' } }).lean();
      lotCapacity = Math.max(1, spaces.length);
      lotNameSnapshot = lot.name;
      if (spaces.length) {
        avgSmartKmFromLot = spaces.reduce((acc, s) => acc + s.distanceMeters, 0) / spaces.length / 1000;
      }
    }

    const { assumptions, results } = calculateSimulationMetrics({
      vehicleCount,
      occupancyPct,
      lotCapacity,
      avgMileageKmPerL,
      fuelType,
      avgSmartKmFromLot
    });

    const run = await SimulationRun.create({
      managerId: req.user._id,
      lotId: lotId || null,
      lotNameSnapshot,
      vehicleCount,
      occupancyPct,
      assumptions,
      results
    });

    res.status(201).json({ run });
  })
);

export default router;
