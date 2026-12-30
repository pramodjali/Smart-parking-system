import express from 'express';
import { Lot } from '../models/Lot.js';
import { ParkingSpace } from '../models/ParkingSpace.js';
import { ParkingSession } from '../models/ParkingSession.js';
import { HttpError, requireAuth, requireOwnedLot, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { calculateSessionMetrics } from '../utils/emissions.js';
import { isValidObjectId, normalizeAndValidatePlate, toCsv } from '../utils/validation.js';

const router = express.Router();

/**
 * Atomically claims the nearest suitable available space (or a specified space for Manager walk-ins)
 * and creates a ParkingSession. Prevents two concurrent requests from claiming the same space.
 */
async function createSessionAtomic({
  lot,
  vehicleType,
  fuelType,
  mileageKmPerL,
  registrationRaw,
  userId = null,
  driverName = 'Walk-in Driver',
  createdByRole = 'user',
  preferredSpaceId = null
}) {
  const registration = normalizeAndValidatePlate(registrationRaw);
  if (!registration) {
    throw new HttpError(400, 'Invalid registration plate. Use Indian RTO (e.g. KA 03 MN 4521) or BH format (23 BH 1234 AB).');
  }
  if (!['two', 'four'].includes(vehicleType)) {
    throw new HttpError(400, 'Vehicle type must be "two" or "four".');
  }
  if (!['petrol', 'diesel'].includes(fuelType)) {
    throw new HttpError(400, 'Fuel type must be "petrol" or "diesel".');
  }
  const mileage = Number(mileageKmPerL);
  if (Number.isNaN(mileage) || mileage < 1 || mileage > 150) {
    throw new HttpError(400, 'Mileage must be a number between 1 and 150 km/L.');
  }

  const alreadyParked = await ParkingSession.findOne({ lotId: lot._id, registration, status: 'active' });
  if (alreadyParked) {
    throw new HttpError(409, `Vehicle ${registration} already has an active parking session in this lot.`);
  }

  let candidates;
  if (preferredSpaceId) {
    if (!isValidObjectId(preferredSpaceId)) throw new HttpError(400, 'Invalid preferred space ID.');
    const sp = await ParkingSpace.findOne({ _id: preferredSpaceId, lotId: lot._id });
    if (!sp) throw new HttpError(404, 'Selected parking space not found in this lot.');
    if (sp.status !== 'available') {
      throw new HttpError(409, `Space ${sp.label} is not available (status: ${sp.status}).`);
    }
    if (sp.vehicleType !== 'any' && sp.vehicleType !== vehicleType) {
      throw new HttpError(400, `Space ${sp.label} is restricted to ${sp.vehicleType}-wheelers.`);
    }
    candidates = [sp];
  } else {
    candidates = await ParkingSpace.find({
      lotId: lot._id,
      status: 'available',
      vehicleType: { $in: [vehicleType, 'any'] }
    }).sort({ distanceMeters: 1, label: 1 });
  }

  if (!candidates.length) {
    throw new HttpError(409, `No suitable available ${vehicleType === 'two' ? 'two-wheeler' : 'four-wheeler'} spaces in ${lot.name}.`);
  }

  const totalCapacity = await ParkingSpace.countDocuments({
    lotId: lot._id,
    status: { $ne: 'maintenance' }
  });
  const occupiedBefore = await ParkingSpace.countDocuments({ lotId: lot._id, status: 'occupied' });
  const totalLotSessions = await ParkingSession.countDocuments({ lotId: lot._id });

  let claimedSpace = null;
  for (const candidate of candidates) {
    const updated = await ParkingSpace.findOneAndUpdate(
      { _id: candidate._id, lotId: lot._id, status: 'available' },
      { $set: { status: 'occupied' } },
      { new: true }
    );
    if (updated) {
      claimedSpace = updated;
      break;
    }
  }

  if (!claimedSpace) {
    throw new HttpError(409, 'Selected space(s) were just claimed by another arrival. Please try again.');
  }

  const metrics = calculateSessionMetrics({
    distanceMeters: claimedSpace.distanceMeters,
    occupiedBeforeEntry: occupiedBefore,
    totalCapacity,
    sessionSequenceIndex: totalLotSessions,
    fuelType,
    mileageKmPerL: mileage
  });

  try {
    const session = await ParkingSession.create({
      lotId: lot._id,
      lotNameSnapshot: lot.name,
      spaceId: claimedSpace._id,
      spaceLabelSnapshot: claimedSpace.label,
      userId,
      driverNameSnapshot: driverName,
      registration,
      vehicleType,
      fuelType,
      mileageKmPerL: mileage,
      distanceMetersSnapshot: claimedSpace.distanceMeters,
      ...metrics,
      status: 'active',
      enteredAt: new Date(),
      createdByRole
    });

    await ParkingSpace.updateOne({ _id: claimedSpace._id }, { $set: { activeSessionId: session._id } });
    return { session, space: claimedSpace };
  } catch (err) {
    await ParkingSpace.updateOne(
      { _id: claimedSpace._id },
      { $set: { status: 'available', activeSessionId: null } }
    );
    throw err;
  }
}

router.post(
  '/request',
  requireAuth,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const { lotId, registration, vehicleType, fuelType, mileageKmPerL } = req.body;
    if (!isValidObjectId(lotId)) throw new HttpError(400, 'Select a valid parking lot.');
    const lot = await Lot.findOne({ _id: lotId, isActive: true });
    if (!lot) throw new HttpError(404, 'Parking lot not found or inactive.');

    const result = await createSessionAtomic({
      lot,
      vehicleType,
      fuelType,
      mileageKmPerL,
      registrationRaw: registration,
      userId: req.user._id,
      driverName: req.user.name,
      createdByRole: 'user'
    });

    req.app.get('realtime')?.emitSessionChanged({
      lotId: lot._id,
      managerId: lot.managerId,
      userId: req.user._id,
      reason: 'driver-entry'
    });
    res.status(201).json(result);
  })
);

router.post(
  '/walkin',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const { registration, vehicleType, fuelType, mileageKmPerL, driverName, preferredSpaceId } = req.body;
    const result = await createSessionAtomic({
      lot: req.lot,
      vehicleType,
      fuelType,
      mileageKmPerL,
      registrationRaw: registration,
      userId: null,
      driverName: String(driverName || 'Walk-in Driver').trim() || 'Walk-in Driver',
      createdByRole: 'manager',
      preferredSpaceId: preferredSpaceId || null
    });

    req.app.get('realtime')?.emitSessionChanged({
      lotId: req.lot._id,
      managerId: req.lot.managerId,
      userId: null,
      reason: 'walkin-entry'
    });
    res.status(201).json(result);
  })
);

router.patch(
  '/:sessionId/reassign',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const { sessionId } = req.params;
    const { targetSpaceId } = req.body;
    if (!isValidObjectId(sessionId) || !isValidObjectId(targetSpaceId)) {
      throw new HttpError(400, 'Invalid session or space ID.');
    }

    const session = await ParkingSession.findById(sessionId);
    if (!session) throw new HttpError(404, 'Parking session not found.');
    if (session.status !== 'active') throw new HttpError(409, 'Only active sessions can be reassigned.');

    const lot = await Lot.findById(session.lotId);
    if (!lot || !lot.managerId.equals(req.user._id)) {
      throw new HttpError(403, 'You can only manage sessions in lots you own.');
    }

    const target = await ParkingSpace.findOneAndUpdate(
      {
        _id: targetSpaceId,
        lotId: lot._id,
        status: 'available',
        vehicleType: { $in: [session.vehicleType, 'any'] }
      },
      { $set: { status: 'occupied', activeSessionId: session._id } },
      { new: true }
    );

    if (!target) {
      throw new HttpError(409, 'Target space is unavailable or incompatible with this vehicle.');
    }

    const previousSpaceId = session.spaceId;
    session.spaceId = target._id;
    session.spaceLabelSnapshot = target.label;
    session.distanceMetersSnapshot = target.distanceMeters;
    await session.save();

    if (previousSpaceId && String(previousSpaceId) !== String(target._id)) {
      await ParkingSpace.updateOne(
        { _id: previousSpaceId },
        { $set: { status: 'available', activeSessionId: null } }
      );
    }

    req.app.get('realtime')?.emitSessionChanged({
      lotId: lot._id,
      managerId: lot.managerId,
      userId: session.userId,
      reason: 'space-reassigned'
    });
    res.json({ session, space: target });
  })
);

router.post(
  '/:sessionId/checkout',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) throw new HttpError(400, 'Invalid session ID.');

    const session = await ParkingSession.findById(sessionId);
    if (!session) throw new HttpError(404, 'Parking session not found.');

    if (req.user.role === 'user') {
      if (!session.userId || !session.userId.equals(req.user._id)) {
        throw new HttpError(403, 'You can only check out your own active parking sessions.');
      }
    } else if (req.user.role === 'manager') {
      const lot = await Lot.findById(session.lotId);
      if (!lot || !lot.managerId.equals(req.user._id)) {
        throw new HttpError(403, 'You can only check out vehicles in lots you manage.');
      }
    }

    if (session.status !== 'active') {
      throw new HttpError(409, 'This parking session has already been checked out.');
    }

    session.status = 'completed';
    session.exitedAt = new Date();
    session.exitSource = req.user.role === 'user' ? 'driver' : 'manager_confirmed';
    await session.save();

    if (session.spaceId) {
      await ParkingSpace.updateOne(
        { _id: session.spaceId, activeSessionId: session._id },
        { $set: { status: 'available', activeSessionId: null } }
      );
    }

    const ownerLot = await Lot.findById(session.lotId).select('managerId').lean();
    req.app.get('realtime')?.emitSessionChanged({
      lotId: session.lotId,
      managerId: ownerLot?.managerId || null,
      userId: session.userId,
      reason: 'checkout'
    });
    res.json({ session });
  })
);

router.get(
  '/my',
  requireAuth,
  requireRole('user'),
  asyncHandler(async (req, res) => {
    const sessions = await ParkingSession.find({ userId: req.user._id }).sort({ enteredAt: -1 }).lean();
    res.json({ sessions });
  })
);

router.get(
  '/',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const ownedLots = await Lot.find({ managerId: req.user._id }).select('_id').lean();
    const ownedIds = ownedLots.map(l => l._id);

    const filter = { lotId: { $in: ownedIds } };
    if (req.query.lotId) {
      if (!isValidObjectId(req.query.lotId)) throw new HttpError(400, 'Invalid lotId filter.');
      const ownsTarget = ownedIds.some(id => String(id) === req.query.lotId);
      if (!ownsTarget) throw new HttpError(403, 'You can only view records for lots you manage.');
      filter.lotId = req.query.lotId;
    }
    if (req.query.status && ['active', 'completed'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.search) {
      const q = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { registration: { $regex: q, $options: 'i' } },
        { spaceLabelSnapshot: { $regex: q, $options: 'i' } },
        { driverNameSnapshot: { $regex: q, $options: 'i' } }
      ];
    }
    if (req.query.from || req.query.to) {
      filter.enteredAt = {};
      if (req.query.from) filter.enteredAt.$gte = new Date(req.query.from);
      if (req.query.to) {
        const end = new Date(req.query.to);
        end.setHours(23, 59, 59, 999);
        filter.enteredAt.$lte = end;
      }
    }

    const sessions = await ParkingSession.find(filter).sort({ enteredAt: -1 }).lean();

    if (req.query.format === 'csv') {
      const headers = [
        'Lot',
        'Space',
        'Registration',
        'Vehicle Type',
        'Fuel',
        'Mileage km/L',
        'Status',
        'Exit Source',
        'Entered At',
        'Exited At',
        'Smart Search km',
        'Traditional Search km',
        'Fuel Used L',
        'Fuel Saved L',
        'CO2 kg',
        'CO2 Avoided kg'
      ];
      const rows = sessions.map(s => [
        s.lotNameSnapshot,
        s.spaceLabelSnapshot,
        s.registration,
        s.vehicleType,
        s.fuelType,
        s.mileageKmPerL,
        s.status,
        s.exitSource || '',
        new Date(s.enteredAt).toISOString(),
        s.exitedAt ? new Date(s.exitedAt).toISOString() : '',
        s.smartDistanceKm,
        s.traditionalDistanceKm,
        s.fuelUsedL,
        s.fuelSavedL,
        s.co2Kg,
        s.co2AvoidedKg
      ]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="ecopark-parking-records.csv"');
      return res.send(toCsv(headers, rows));
    }

    return res.json({ sessions });
  })
);

export default router;
