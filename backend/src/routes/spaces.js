import express from 'express';
import { ParkingSpace } from '../models/ParkingSpace.js';
import { ParkingSession } from '../models/ParkingSession.js';
import { Lot } from '../models/Lot.js';
import { HttpError, requireAuth, requireOwnedLot, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { computeDistanceMeters } from '../utils/emissions.js';
import { isValidObjectId } from '../utils/validation.js';

const router = express.Router();

router.get(
  '/:lotId/spaces',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { lotId } = req.params;
    if (!isValidObjectId(lotId)) throw new HttpError(400, 'Invalid parking lot ID.');
    const lot = await Lot.findById(lotId);
    if (!lot) throw new HttpError(404, 'Parking lot not found.');

    if (req.user.role === 'manager') {
      if (!lot.managerId.equals(req.user._id)) {
        throw new HttpError(403, 'You can only view spaces for lots you manage.');
      }
      const spaces = await ParkingSpace.find({ lotId: lot._id }).sort({ row: 1, col: 1 }).lean();
      const activeIds = spaces.map(s => s.activeSessionId).filter(Boolean);
      const activeSessions = activeIds.length
        ? await ParkingSession.find({ _id: { $in: activeIds } }).lean()
        : [];
      const sessionMap = new Map(activeSessions.map(s => [String(s._id), s]));

      const enriched = spaces.map(sp => ({
        ...sp,
        activeSession: sp.activeSessionId ? sessionMap.get(String(sp.activeSessionId)) || null : null
      }));
      return res.json({ lot, spaces: enriched });
    }

    if (!lot.isActive) {
      throw new HttpError(404, 'Parking lot is not currently active.');
    }

    const spaces = await ParkingSpace.find({ lotId: lot._id }).sort({ row: 1, col: 1 }).lean();
    const myActiveSessions = await ParkingSession.find({
      lotId: lot._id,
      userId: req.user._id,
      status: 'active'
    }).lean();
    const mySpaceIds = new Set(myActiveSessions.map(s => String(s.spaceId)));

    // Sanitized view for drivers: never expose other drivers' plates, names, or session IDs
    const sanitized = spaces.map(sp => ({
      _id: sp._id,
      lotId: sp.lotId,
      label: sp.label,
      row: sp.row,
      col: sp.col,
      vehicleType: sp.vehicleType,
      status: sp.status,
      distanceMeters: sp.distanceMeters,
      isMine: mySpaceIds.has(String(sp._id))
    }));

    return res.json({ lot, spaces: sanitized });
  })
);

router.post(
  '/:lotId/spaces',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const lot = req.lot;
    const label = String(req.body.label || '').trim().toUpperCase();
    const row = Number(req.body.row);
    const col = Number(req.body.col);
    const vehicleType = req.body.vehicleType || 'four';
    const status = req.body.status || 'available';

    if (!label || label.length > 16) throw new HttpError(400, 'Space label must be 1–16 characters.');
    if (!Number.isInteger(row) || row < 0 || row >= lot.rows || !Number.isInteger(col) || col < 0 || col >= lot.cols) {
      throw new HttpError(400, `Coordinates must be within 0..${lot.rows - 1} rows and 0..${lot.cols - 1} cols.`);
    }
    if (!['two', 'four', 'any'].includes(vehicleType)) throw new HttpError(400, 'Invalid vehicle type.');
    if (!['available', 'reserved', 'maintenance'].includes(status)) {
      throw new HttpError(400, 'New space status must be available, reserved, or maintenance.');
    }

    const space = await ParkingSpace.create({
      lotId: lot._id,
      label,
      row,
      col,
      vehicleType,
      status,
      distanceMeters: computeDistanceMeters(lot, row, col)
    });

    await Lot.updateOne({ _id: lot._id }, { $set: { updatedAt: new Date() } });
    req.app.get('realtime')?.emitLotChanged({ lotId: lot._id, managerId: req.user._id, reason: 'space-added' });
    res.status(201).json({ space });
  })
);

router.put(
  '/:lotId/layout',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const lot = req.lot;
    const nextRows = req.body.rows !== undefined ? Number(req.body.rows) : lot.rows;
    const nextCols = req.body.cols !== undefined ? Number(req.body.cols) : lot.cols;
    const nextName = req.body.name !== undefined ? String(req.body.name).trim() : lot.name;
    const nextEntrance = req.body.entrance || lot.entrance;
    const incomingSpaces = req.body.spaces;

    if (!nextName || nextName.length < 2 || nextName.length > 100) {
      throw new HttpError(400, 'Lot name must be 2–100 characters.');
    }
    if (!Number.isInteger(nextRows) || nextRows < 1 || nextRows > 30 || !Number.isInteger(nextCols) || nextCols < 1 || nextCols > 30) {
      throw new HttpError(400, 'Rows and columns must be integers between 1 and 30.');
    }
    const eRow = Number(nextEntrance.row ?? 0);
    const eCol = Number(nextEntrance.col ?? 0);
    if (!Number.isInteger(eRow) || eRow < 0 || eRow >= nextRows || !Number.isInteger(eCol) || eCol < 0 || eCol >= nextCols) {
      throw new HttpError(400, 'Entrance coordinates must fall within the grid.');
    }
    if (!Array.isArray(incomingSpaces)) {
      throw new HttpError(400, 'spaces array is required.');
    }

    const seenLabels = new Set();
    const seenCoords = new Set();
    const normalized = incomingSpaces.map(sp => {
      const label = String(sp.label || '').trim().toUpperCase();
      const row = Number(sp.row);
      const col = Number(sp.col);
      const vehicleType = sp.vehicleType || 'four';
      const status = sp.status || 'available';
      if (!label || label.length > 16) throw new HttpError(400, 'Every space requires a label (1–16 chars).');
      if (!Number.isInteger(row) || row < 0 || row >= nextRows || !Number.isInteger(col) || col < 0 || col >= nextCols) {
        throw new HttpError(400, `Space ${label} is outside grid bounds (${nextRows}×${nextCols}).`);
      }
      if (!['two', 'four', 'any'].includes(vehicleType)) throw new HttpError(400, `Invalid vehicle type for ${label}.`);
      if (!['available', 'occupied', 'reserved', 'maintenance'].includes(status)) {
        throw new HttpError(400, `Invalid status for ${label}.`);
      }
      if (seenLabels.has(label)) throw new HttpError(400, `Duplicate space label: ${label}.`);
      const coord = `${row}:${col}`;
      if (seenCoords.has(coord)) throw new HttpError(400, `Two spaces cannot occupy row ${row + 1}, col ${col + 1}.`);
      seenLabels.add(label);
      seenCoords.add(coord);
      return {
        _id: sp._id && isValidObjectId(sp._id) ? String(sp._id) : null,
        label,
        row,
        col,
        vehicleType,
        status
      };
    });

    const existingSpaces = await ParkingSpace.find({ lotId: lot._id });
    const existingById = new Map(existingSpaces.map(sp => [String(sp._id), sp]));
    const activeSessions = await ParkingSession.find({ lotId: lot._id, status: 'active' });
    const activeBySpaceId = new Map(activeSessions.filter(s => s.spaceId).map(s => [String(s.spaceId), s]));
    const incomingById = new Map(normalized.filter(s => s._id).map(s => [s._id, s]));

    // Verify all referenced _id values belong to this lot before any mutation
    for (const id of incomingById.keys()) {
      if (!existingById.has(id)) {
        throw new HttpError(400, `Space ID ${id} does not belong to lot "${lot.name}".`);
      }
    }

    // Enforce protection on spaces with active sessions
    for (const oldSpace of existingSpaces) {
      const activeSession = activeBySpaceId.get(String(oldSpace._id));
      if (!activeSession) continue;

      const updated = incomingById.get(String(oldSpace._id));
      if (!updated) {
        throw new HttpError(409, `Cannot remove space ${oldSpace.label}: it has an active session (${activeSession.registration}).`);
      }
      if (updated.status !== 'occupied') {
        throw new HttpError(409, `Cannot change status of occupied space ${oldSpace.label} while ${activeSession.registration} is parked.`);
      }
      if (updated.vehicleType !== 'any' && updated.vehicleType !== activeSession.vehicleType) {
        throw new HttpError(409, `Cannot make space ${oldSpace.label} incompatible with active vehicle ${activeSession.registration}.`);
      }
    }

    // Capture full pre-save snapshot for rollback if a DB write fails mid-save
    const lotSnapshot = {
      name: lot.name,
      description: lot.description,
      rows: lot.rows,
      cols: lot.cols,
      entrance: { ...lot.entrance.toObject() },
      baseMeters: lot.baseMeters,
      rowStepMeters: lot.rowStepMeters,
      colStepMeters: lot.colStepMeters
    };
    const spaceSnapshots = existingSpaces.map(sp => sp.toObject());

    try {
      // Update lot metadata
      lot.name = nextName;
      if (req.body.description !== undefined) lot.description = String(req.body.description).trim();
      lot.rows = nextRows;
      lot.cols = nextCols;
      lot.entrance = {
        row: eRow,
        col: eCol,
        label: String(nextEntrance.label || lot.entrance.label || 'Main Entrance').trim()
      };
      if (req.body.baseMeters !== undefined) lot.baseMeters = Math.max(1, Number(req.body.baseMeters));
      if (req.body.rowStepMeters !== undefined) lot.rowStepMeters = Math.max(1, Number(req.body.rowStepMeters));
      if (req.body.colStepMeters !== undefined) lot.colStepMeters = Math.max(1, Number(req.body.colStepMeters));
      await lot.save();

      // Remove deleted spaces (safe because active ones were verified above)
      const idsToDelete = existingSpaces.filter(sp => !incomingById.has(String(sp._id))).map(sp => sp._id);
      if (idsToDelete.length) {
        await ParkingSpace.deleteMany({ _id: { $in: idsToDelete }, lotId: lot._id });
      }

      // Two-phase update to avoid transient unique index collisions when swapping labels or coordinates
      const existingIdsToUpdate = normalized.filter(s => s._id).map(s => s._id);
      if (existingIdsToUpdate.length) {
        await ParkingSpace.collection.bulkWrite(
          existingIdsToUpdate.map((id, idx) => ({
            updateOne: {
              filter: { _id: existingById.get(id)._id },
              update: { $set: { label: `__TMP_${idx}_${id.slice(-6)}`, row: 1000 + idx, col: 1000 + idx } }
            }
          }))
        );
      }

      for (const sp of normalized) {
        const distanceMeters = computeDistanceMeters(lot, sp.row, sp.col);
        if (sp._id) {
          const hasActive = activeBySpaceId.has(sp._id);
          await ParkingSpace.findOneAndUpdate(
            { _id: sp._id, lotId: lot._id },
            {
              $set: {
                label: sp.label,
                row: sp.row,
                col: sp.col,
                vehicleType: sp.vehicleType,
                status: hasActive ? 'occupied' : (sp.status === 'occupied' ? 'available' : sp.status),
                distanceMeters
              }
            }
          );
        } else {
          await ParkingSpace.create({
            lotId: lot._id,
            label: sp.label,
            row: sp.row,
            col: sp.col,
            vehicleType: sp.vehicleType,
            status: sp.status === 'occupied' ? 'available' : sp.status,
            distanceMeters
          });
        }
      }
    } catch (writeErr) {
      // Restore previous saved lot & space records on failure
      await Lot.updateOne({ _id: lot._id }, { $set: lotSnapshot });
      await ParkingSpace.deleteMany({ lotId: lot._id });
      if (spaceSnapshots.length) {
        await ParkingSpace.collection.insertMany(spaceSnapshots);
      }
      throw writeErr;
    }

    const affectedUserIds = [];
    if (nextName !== lotSnapshot.name) {
      await ParkingSession.updateMany(
        { lotId: lot._id, status: 'active' },
        { $set: { lotNameSnapshot: nextName } }
      );
      for (const s of activeSessions) {
        if (s.userId) affectedUserIds.push(s.userId);
      }
    }
    for (const sp of normalized) {
      if (!sp._id) continue;
      const activeSession = activeBySpaceId.get(sp._id);
      if (activeSession && activeSession.spaceLabelSnapshot !== sp.label) {
        await ParkingSession.updateOne(
          { _id: activeSession._id },
          { $set: { spaceLabelSnapshot: sp.label } }
        );
        if (activeSession.userId) affectedUserIds.push(activeSession.userId);
      }
    }

    const updatedSpaces = await ParkingSpace.find({ lotId: lot._id }).sort({ row: 1, col: 1 }).lean();
    req.app.get('realtime')?.emitLotChanged({
      lotId: lot._id,
      managerId: req.user._id,
      reason: 'layout-saved',
      affectedUserIds
    });
    res.json({ lot, spaces: updatedSpaces });
  })
);

router.patch(
  '/:lotId/spaces/:spaceId',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const { spaceId } = req.params;
    if (!isValidObjectId(spaceId)) throw new HttpError(400, 'Invalid space ID.');
    const space = await ParkingSpace.findOne({ _id: spaceId, lotId: req.lot._id });
    if (!space) throw new HttpError(404, 'Parking space not found.');

    const activeSession = space.activeSessionId
      ? await ParkingSession.findOne({ _id: space.activeSessionId, status: 'active' })
      : await ParkingSession.findOne({ spaceId: space._id, status: 'active' });

    if (req.body.status !== undefined) {
      if (!['available', 'occupied', 'reserved', 'maintenance'].includes(req.body.status)) {
        throw new HttpError(400, 'Invalid space status.');
      }
      if (activeSession && req.body.status !== 'occupied') {
        throw new HttpError(409, `Cannot set space ${space.label} to ${req.body.status} while ${activeSession.registration} is parked.`);
      }
      if (!activeSession && req.body.status === 'occupied') {
        throw new HttpError(400, 'Register a vehicle session instead of manually marking an empty space occupied.');
      }
      space.status = req.body.status;
    }

    if (req.body.vehicleType !== undefined) {
      if (!['two', 'four', 'any'].includes(req.body.vehicleType)) {
        throw new HttpError(400, 'Invalid vehicle type.');
      }
      if (activeSession && req.body.vehicleType !== 'any' && req.body.vehicleType !== activeSession.vehicleType) {
        throw new HttpError(409, `Cannot change compatibility while ${activeSession.registration} is parked.`);
      }
      space.vehicleType = req.body.vehicleType;
    }

    const prevLabel = space.label;
    if (req.body.label !== undefined) {
      const label = String(req.body.label).trim().toUpperCase();
      if (!label || label.length > 16) throw new HttpError(400, 'Label must be 1–16 characters.');
      space.label = label;
    }

    if (req.body.row !== undefined || req.body.col !== undefined) {
      const r = req.body.row !== undefined ? Number(req.body.row) : space.row;
      const c = req.body.col !== undefined ? Number(req.body.col) : space.col;
      if (!Number.isInteger(r) || r < 0 || r >= req.lot.rows || !Number.isInteger(c) || c < 0 || c >= req.lot.cols) {
        throw new HttpError(400, 'Space coordinates are outside lot grid bounds.');
      }
      space.row = r;
      space.col = c;
      space.distanceMeters = computeDistanceMeters(req.lot, r, c);
    }

    await space.save();

    const affectedUserIds = [];
    if (activeSession && space.label !== prevLabel) {
      activeSession.spaceLabelSnapshot = space.label;
      await activeSession.save();
      if (activeSession.userId) affectedUserIds.push(activeSession.userId);
    }

    await Lot.updateOne({ _id: req.lot._id }, { $set: { updatedAt: new Date() } });
    req.app.get('realtime')?.emitLotChanged({
      lotId: req.lot._id,
      managerId: req.user._id,
      reason: 'space-updated',
      affectedUserIds
    });
    res.json({ space });
  })
);

router.delete(
  '/:lotId/spaces/:spaceId',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const { spaceId } = req.params;
    if (!isValidObjectId(spaceId)) throw new HttpError(400, 'Invalid space ID.');
    const space = await ParkingSpace.findOne({ _id: spaceId, lotId: req.lot._id });
    if (!space) throw new HttpError(404, 'Parking space not found.');

    const activeSession = await ParkingSession.findOne({ spaceId: space._id, status: 'active' });
    if (activeSession || space.status === 'occupied') {
      throw new HttpError(409, `Cannot remove space ${space.label}: it currently has an active parking session.`);
    }

    await space.deleteOne();
    await Lot.updateOne({ _id: req.lot._id }, { $set: { updatedAt: new Date() } });
    req.app.get('realtime')?.emitLotChanged({ lotId: req.lot._id, managerId: req.user._id, reason: 'space-deleted' });
    res.json({ deleted: true, spaceId });
  })
);

export default router;
