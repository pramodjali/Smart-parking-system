import express from 'express';
import { Lot } from '../models/Lot.js';
import { ParkingSpace } from '../models/ParkingSpace.js';
import { ParkingSession } from '../models/ParkingSession.js';
import { HttpError, requireAuth, requireOwnedLot, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { computeDistanceMeters } from '../utils/emissions.js';

const router = express.Router();

function summarizeSpaces(spaces) {
  const counts = {
    totalSpaces: spaces.length,
    available: 0,
    occupied: 0,
    reserved: 0,
    maintenance: 0,
    availableTwo: 0,
    availableFour: 0,
    availableAny: 0
  };
  for (const s of spaces) {
    counts[s.status] = (counts[s.status] || 0) + 1;
    if (s.status === 'available') {
      if (s.vehicleType === 'two') counts.availableTwo += 1;
      else if (s.vehicleType === 'four') counts.availableFour += 1;
      else counts.availableAny += 1;
    }
  }
  return counts;
}

function generateInitialSpaces({ lot, totalSpaces = 0, twoCount = 0, anyCount = 0 }) {
  const count = Math.min(lot.rows * lot.cols, Math.max(0, Number(totalSpaces) || 0));
  const safeAny = Math.min(count, Math.max(0, Number(anyCount) || 0));
  const safeTwo = Math.min(count - safeAny, Math.max(0, Number(twoCount) || 0));
  const fourCount = count - safeAny - safeTwo;

  const types = [
    ...Array.from({ length: fourCount }, () => 'four'),
    ...Array.from({ length: safeTwo }, () => 'two'),
    ...Array.from({ length: safeAny }, () => 'any')
  ];

  const spaces = [];
  for (let idx = 0; idx < count; idx++) {
    const row = Math.floor(idx / lot.cols);
    const col = idx % lot.cols;
    spaces.push({
      lotId: lot._id,
      label: `S${String(idx + 1).padStart(2, '0')}`,
      row,
      col,
      vehicleType: types[idx],
      status: 'available',
      distanceMeters: computeDistanceMeters(lot, row, col)
    });
  }
  return spaces;
}

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const filter = req.user.role === 'manager' ? { managerId: req.user._id } : { isActive: true };
    const sortOrder = req.user.role === 'manager' ? { createdAt: 1 } : { updatedAt: -1, createdAt: -1 };
    const lots = await Lot.find(filter).sort(sortOrder).lean();
    const lotIds = lots.map(l => l._id);
    const allSpaces = lotIds.length ? await ParkingSpace.find({ lotId: { $in: lotIds } }).lean() : [];

    const byLot = new Map();
    for (const s of allSpaces) {
      const key = String(s.lotId);
      if (!byLot.has(key)) byLot.set(key, []);
      byLot.get(key).push(s);
    }

    const enriched = lots.map(lot => {
      const summary = summarizeSpaces(byLot.get(String(lot._id)) || []);
      return {
        ...lot,
        summary
      };
    });

    res.json({ lots: enriched });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const rows = Number(req.body.rows);
    const cols = Number(req.body.cols);
    const baseMeters = Number(req.body.baseMeters ?? 18);
    const rowStepMeters = Number(req.body.rowStepMeters ?? 16);
    const colStepMeters = Number(req.body.colStepMeters ?? 6);
    const entrance = req.body.entrance || { row: 0, col: 0, label: 'Main Entrance' };

    if (name.length < 2 || name.length > 100) {
      throw new HttpError(400, 'Lot name must be between 2 and 100 characters.');
    }
    if (!Number.isInteger(rows) || rows < 1 || rows > 30 || !Number.isInteger(cols) || cols < 1 || cols > 30) {
      throw new HttpError(400, 'Rows and columns must be integers between 1 and 30.');
    }
    const eRow = Number(entrance.row ?? 0);
    const eCol = Number(entrance.col ?? 0);
    if (!Number.isInteger(eRow) || eRow < 0 || eRow >= rows || !Number.isInteger(eCol) || eCol < 0 || eCol >= cols) {
      throw new HttpError(400, 'Entrance coordinates must fall inside the lot grid.');
    }

    // Validate spaces payload completely before persisting the Lot
    let validatedSpacesInput = null;
    if (Array.isArray(req.body.spaces) && req.body.spaces.length > 0) {
      const seenLabels = new Set();
      const seenCoords = new Set();
      validatedSpacesInput = req.body.spaces.map(sp => {
        const label = String(sp.label || '').trim().toUpperCase();
        const r = Number(sp.row);
        const c = Number(sp.col);
        const vType = sp.vehicleType || 'four';
        const status = sp.status || 'available';
        if (!label || label.length > 16) throw new HttpError(400, 'Each space must have a label (1-16 chars).');
        if (!Number.isInteger(r) || r < 0 || r >= rows || !Number.isInteger(c) || c < 0 || c >= cols) {
          throw new HttpError(400, `Space ${label} coordinates are outside grid bounds.`);
        }
        if (!['two', 'four', 'any'].includes(vType)) throw new HttpError(400, `Invalid vehicle type on ${label}.`);
        if (!['available', 'reserved', 'maintenance'].includes(status)) {
          throw new HttpError(400, `Initial status for ${label} must be available, reserved, or maintenance.`);
        }
        if (seenLabels.has(label)) throw new HttpError(400, `Duplicate space label: ${label}.`);
        const coordKey = `${r}:${c}`;
        if (seenCoords.has(coordKey)) throw new HttpError(400, `Duplicate coordinates at row ${r + 1}, col ${c + 1}.`);
        seenLabels.add(label);
        seenCoords.add(coordKey);
        return { label, row: r, col: c, vehicleType: vType, status };
      });
    }

    const lot = await Lot.create({
      managerId: req.user._id,
      name,
      description,
      rows,
      cols,
      entrance: { row: eRow, col: eCol, label: String(entrance.label || 'Main Entrance').trim() || 'Main Entrance' },
      baseMeters,
      rowStepMeters,
      colStepMeters
    });

    let createdSpaces = [];
    try {
      if (validatedSpacesInput) {
        const docs = validatedSpacesInput.map(sp => ({
          ...sp,
          lotId: lot._id,
          distanceMeters: computeDistanceMeters(lot, sp.row, sp.col)
        }));
        createdSpaces = await ParkingSpace.insertMany(docs);
      } else if (req.body.generator) {
        const docs = generateInitialSpaces({
          lot,
          totalSpaces: req.body.generator.totalSpaces,
          twoCount: req.body.generator.twoCount,
          anyCount: req.body.generator.anyCount
        });
        if (docs.length) createdSpaces = await ParkingSpace.insertMany(docs);
      }
    } catch (err) {
      await ParkingSpace.deleteMany({ lotId: lot._id });
      await lot.deleteOne();
      throw err;
    }

    req.app.get('realtime')?.emitLotChanged({ lotId: lot._id, managerId: req.user._id, reason: 'lot-created' });
    res.status(201).json({
      lot: { ...lot.toJSON(), summary: summarizeSpaces(createdSpaces) },
      spaces: createdSpaces
    });
  })
);

router.patch(
  '/:lotId',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const lot = req.lot;
    const nextRows = req.body.rows !== undefined ? Number(req.body.rows) : lot.rows;
    const nextCols = req.body.cols !== undefined ? Number(req.body.cols) : lot.cols;

    if (!Number.isInteger(nextRows) || nextRows < 1 || nextRows > 30 || !Number.isInteger(nextCols) || nextCols < 1 || nextCols > 30) {
      throw new HttpError(400, 'Rows and columns must be integers between 1 and 30.');
    }

    const spaces = await ParkingSpace.find({ lotId: lot._id });
    const outOfBounds = spaces.find(s => s.row >= nextRows || s.col >= nextCols);
    if (outOfBounds) {
      throw new HttpError(409, `Cannot shrink grid: space ${outOfBounds.label} is at row ${outOfBounds.row + 1}, col ${outOfBounds.col + 1}.`);
    }

    const prevLotName = lot.name;
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (name.length < 2 || name.length > 100) throw new HttpError(400, 'Lot name must be 2–100 characters.');
      lot.name = name;
    }
    if (req.body.description !== undefined) lot.description = String(req.body.description).trim();
    if (req.body.isActive !== undefined) lot.isActive = Boolean(req.body.isActive);
    lot.rows = nextRows;
    lot.cols = nextCols;

    if (req.body.baseMeters !== undefined) lot.baseMeters = Math.max(1, Number(req.body.baseMeters));
    if (req.body.rowStepMeters !== undefined) lot.rowStepMeters = Math.max(1, Number(req.body.rowStepMeters));
    if (req.body.colStepMeters !== undefined) lot.colStepMeters = Math.max(1, Number(req.body.colStepMeters));

    if (req.body.entrance) {
      const eRow = Number(req.body.entrance.row ?? lot.entrance.row);
      const eCol = Number(req.body.entrance.col ?? lot.entrance.col);
      if (!Number.isInteger(eRow) || eRow < 0 || eRow >= nextRows || !Number.isInteger(eCol) || eCol < 0 || eCol >= nextCols) {
        throw new HttpError(400, 'Entrance coordinates must fall inside the lot grid.');
      }
      lot.entrance = {
        row: eRow,
        col: eCol,
        label: String(req.body.entrance.label || lot.entrance.label || 'Main Entrance').trim()
      };
    }

    if (req.body.cameraConfig) {
      const cfg = req.body.cameraConfig;
      const nextCameraId = cfg.cameraId !== undefined ? String(cfg.cameraId).trim() : (lot.cameraConfig?.cameraId || '');
      const nextThreshold = cfg.confidenceThreshold !== undefined
        ? Number(cfg.confidenceThreshold)
        : (lot.cameraConfig?.confidenceThreshold ?? 0.85);
      const nextRetention = cfg.retentionDays !== undefined
        ? Number(cfg.retentionDays)
        : (lot.cameraConfig?.retentionDays ?? 30);
      const nextProvider = cfg.provider || lot.cameraConfig?.provider || 'plate_recognizer';

      if (Number.isNaN(nextThreshold) || nextThreshold < 0.1 || nextThreshold > 0.99) {
        throw new HttpError(400, 'Confidence threshold must be between 0.10 and 0.99.');
      }
      if (!Number.isInteger(nextRetention) || nextRetention < 1 || nextRetention > 3650) {
        throw new HttpError(400, 'Retention days must be an integer between 1 and 3650.');
      }
      if (!['plate_recognizer', 'webhook_anpr'].includes(nextProvider)) {
        throw new HttpError(400, 'Invalid camera recognition provider.');
      }
      if (Boolean(cfg.enabled) && !nextCameraId) {
        throw new HttpError(400, 'Camera ID is required before enabling exit camera detection.');
      }

      lot.cameraConfig = {
        cameraId: nextCameraId,
        cameraName: String(cfg.cameraName || lot.cameraConfig?.cameraName || 'Exit ANPR Camera').trim(),
        enabled: cfg.enabled !== undefined ? Boolean(cfg.enabled) : Boolean(lot.cameraConfig?.enabled),
        provider: nextProvider,
        confidenceThreshold: nextThreshold,
        retentionDays: nextRetention
      };
    }

    await lot.save();

    // Recalculate space distances after entrance/step updates
    await Promise.all(
      spaces.map(sp => {
        sp.distanceMeters = computeDistanceMeters(lot, sp.row, sp.col);
        return sp.save();
      })
    );

    // Keep active parking session display snapshots in sync when lot name changes
    let affectedUserIds = [];
    if (lot.name !== prevLotName) {
      await ParkingSession.updateMany(
        { lotId: lot._id, status: 'active' },
        { $set: { lotNameSnapshot: lot.name } }
      );
      const activeSessions = await ParkingSession.find({ lotId: lot._id, status: 'active', userId: { $ne: null } })
        .select('userId')
        .lean();
      affectedUserIds = activeSessions.map(s => s.userId);
    }

    req.app.get('realtime')?.emitLotChanged({
      lotId: lot._id,
      managerId: req.user._id,
      reason: 'lot-updated',
      affectedUserIds
    });
    res.json({ lot: { ...lot.toJSON(), summary: summarizeSpaces(spaces) }, spaces });
  })
);

router.delete(
  '/:lotId',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const activeCount = await ParkingSession.countDocuments({ lotId: req.lot._id, status: 'active' });
    if (activeCount > 0) {
      throw new HttpError(409, 'Cannot delete a lot with active parking sessions.');
    }
    const deletedLotId = req.lot._id;
    await ParkingSpace.deleteMany({ lotId: deletedLotId });
    await req.lot.deleteOne();
    req.app.get('realtime')?.emitLotChanged({ lotId: deletedLotId, managerId: req.user._id, reason: 'lot-deleted' });
    res.json({ deleted: true });
  })
);

export default router;
