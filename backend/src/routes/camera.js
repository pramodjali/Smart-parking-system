import crypto from 'node:crypto';
import express from 'express';
import { env } from '../config/env.js';
import { Lot } from '../models/Lot.js';
import { ParkingSpace } from '../models/ParkingSpace.js';
import { ParkingSession } from '../models/ParkingSession.js';
import { CameraDetection } from '../models/CameraDetection.js';
import { HttpError, requireAuth, requireOwnedLot, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { processExitDetection, recognizePlateFromImage } from '../services/plateRecognition.js';
import { isValidObjectId } from '../utils/validation.js';

const router = express.Router();

function verifyCameraSecret(providedSecret) {
  const expected = env.cameraWebhookSecret || process.env.CAMERA_WEBHOOK_SECRET || '';
  if (!expected) {
    throw new HttpError(
      503,
      'Camera webhook authentication is not configured. Set CAMERA_WEBHOOK_SECRET in backend/.env.'
    );
  }
  const provided = String(providedSecret || '');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(401, 'Invalid camera webhook secret.');
  }
}

router.get(
  '/status',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (_req, res) => {
    const plateRecognizerConfigured = Boolean(env.plateRecognizerApiKey || process.env.PLATE_RECOGNIZER_API_KEY);
    const webhookSecretConfigured = Boolean(env.cameraWebhookSecret || process.env.CAMERA_WEBHOOK_SECRET);
    const missingRequirements = [];
    if (!plateRecognizerConfigured) {
      missingRequirements.push('PLATE_RECOGNIZER_API_KEY (for backend image-to-plate recognition)');
    }
    if (!webhookSecretConfigured) {
      missingRequirements.push('CAMERA_WEBHOOK_SECRET (for signed edge/exit ANPR camera webhooks)');
    }

    res.json({
      plateRecognizerConfigured,
      webhookSecretConfigured,
      missingRequirements
    });
  })
);

// Signed exit camera webhook endpoint for ANPR cameras or external recognition service
router.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    verifyCameraSecret(req.headers['x-camera-secret']);

    const cameraId = String(req.body.cameraId || '').trim();
    const lotId = req.body.lotId || null;
    const plateText = req.body.plateText !== undefined ? String(req.body.plateText) : '';
    const confidence = Number(req.body.confidence);
    const detectedAt = req.body.detectedAt ? new Date(req.body.detectedAt) : new Date();
    const candidates = Array.isArray(req.body.candidates) ? req.body.candidates : [];

    if (!cameraId) throw new HttpError(400, 'cameraId is required.');
    if (Number.isNaN(confidence) || confidence < 0 || confidence > 1) {
      throw new HttpError(400, 'confidence must be a number between 0 and 1.');
    }
    if (Number.isNaN(detectedAt.getTime())) {
      throw new HttpError(400, 'detectedAt must be a valid timestamp.');
    }

    let lot = null;
    if (lotId) {
      if (!isValidObjectId(lotId)) throw new HttpError(400, 'Invalid lotId.');
      lot = await Lot.findById(lotId);
    } else {
      lot = await Lot.findOne({ 'cameraConfig.cameraId': cameraId });
    }

    if (!lot) throw new HttpError(404, 'No parking lot configured for this exit camera.');
    if (!lot.cameraConfig?.enabled) {
      throw new HttpError(403, `Exit camera is disabled for lot "${lot.name}". Enable it in Settings.`);
    }
    if (lot.cameraConfig.cameraId !== cameraId) {
      throw new HttpError(403, `Camera "${cameraId}" does not match configured exit camera "${lot.cameraConfig.cameraId}".`);
    }

    const detection = await processExitDetection({
      lot,
      cameraId,
      provider: lot.cameraConfig.provider || 'webhook_anpr',
      rawPlateText: plateText,
      confidence,
      detectedAt,
      candidates,
      realtime: req.app.get('realtime')
    });

    res.status(201).json({ detection });
  })
);

// Backend image capture endpoint forwarding a real frame to Plate Recognizer API
router.post(
  '/capture',
  requireAuth,
  requireRole('manager'),
  requireOwnedLot,
  asyncHandler(async (req, res) => {
    const lot = req.lot;
    if (!lot.cameraConfig?.enabled || !lot.cameraConfig?.cameraId) {
      throw new HttpError(400, 'Configure and enable the exit camera in Settings before capturing frames.');
    }

    const recognized = await recognizePlateFromImage({
      imageBase64: req.body.imageBase64,
      cameraId: lot.cameraConfig.cameraId
    });

    const detection = await processExitDetection({
      lot,
      cameraId: lot.cameraConfig.cameraId,
      provider: 'plate_recognizer',
      rawPlateText: recognized.rawPlateText,
      confidence: recognized.confidence,
      detectedAt: new Date(),
      candidates: recognized.candidates,
      realtime: req.app.get('realtime')
    });

    res.status(201).json({ detection });
  })
);

router.get(
  '/detections',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const ownedLots = await Lot.find({ managerId: req.user._id }).lean();
    const ownedIds = ownedLots.map(l => l._id);

    const filter = { lotId: { $in: ownedIds } };
    if (req.query.lotId) {
      if (!isValidObjectId(req.query.lotId)) throw new HttpError(400, 'Invalid lotId.');
      if (!ownedIds.some(id => String(id) === req.query.lotId)) {
        throw new HttpError(403, 'You can only view camera detections for lots you manage.');
      }
      filter.lotId = req.query.lotId;
    }
    if (req.query.reviewStatus && ['auto_closed', 'needs_review', 'confirmed', 'rejected'].includes(req.query.reviewStatus)) {
      filter.reviewStatus = req.query.reviewStatus;
    }
    if (req.query.matchResult && ['matched_auto', 'low_confidence', 'unreadable', 'ambiguous', 'unmatched'].includes(req.query.matchResult)) {
      filter.matchResult = req.query.matchResult;
    }

    const detections = await CameraDetection.find(filter)
      .sort({ detectedAt: -1 })
      .limit(150)
      .populate('matchedSessionId', 'registration spaceLabelSnapshot status enteredAt exitedAt exitSource vehicleType')
      .populate('suggestedSessionIds', 'registration spaceLabelSnapshot status enteredAt vehicleType')
      .lean();

    const activeSessions = await ParkingSession.find({
      lotId: filter.lotId,
      status: 'active'
    })
      .select('lotId registration spaceLabelSnapshot vehicleType enteredAt')
      .sort({ enteredAt: -1 })
      .lean();

    res.json({ detections, activeSessions });
  })
);

router.post(
  '/detections/:detectionId/confirm',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const { detectionId } = req.params;
    const { sessionId, note = '' } = req.body;
    if (!isValidObjectId(detectionId) || !isValidObjectId(sessionId)) {
      throw new HttpError(400, 'Valid detectionId and sessionId are required.');
    }

    const detection = await CameraDetection.findById(detectionId);
    if (!detection) throw new HttpError(404, 'Camera detection not found.');

    const lot = await Lot.findById(detection.lotId);
    if (!lot || !lot.managerId.equals(req.user._id)) {
      throw new HttpError(403, 'You can only review detections for lots you manage.');
    }
    if (detection.reviewStatus !== 'needs_review') {
      throw new HttpError(409, `Detection already resolved (${detection.reviewStatus}).`);
    }

    const session = await ParkingSession.findOneAndUpdate(
      { _id: sessionId, lotId: lot._id, status: 'active' },
      {
        $set: {
          status: 'completed',
          exitedAt: detection.detectedAt || new Date(),
          exitSource: 'manager_confirmed',
          exitDetectionId: detection._id
        }
      },
      { new: true }
    );

    if (!session) {
      throw new HttpError(409, 'Selected parking session is not active in this lot.');
    }

    if (session.spaceId) {
      await ParkingSpace.updateOne(
        { _id: session.spaceId, activeSessionId: session._id },
        { $set: { status: 'available', activeSessionId: null } }
      );
    }

    detection.reviewStatus = 'confirmed';
    detection.matchedSessionId = session._id;
    detection.managerDecision = {
      decidedBy: req.user._id,
      decidedAt: new Date(),
      note: String(note || '').trim(),
      confirmedSessionId: session._id
    };
    detection.auditLog.push({
      action: 'manager_confirmed_exit',
      actorId: req.user._id,
      actorRole: 'manager',
      at: new Date(),
      details: `Manager confirmed exit for ${session.registration} (${session.spaceLabelSnapshot}).${note ? ` Note: ${note}` : ''}`
    });
    await detection.save();

    const realtime = req.app.get('realtime');
    realtime?.emitSessionChanged({
      lotId: lot._id,
      managerId: lot.managerId,
      userId: session.userId || null,
      reason: 'manager-confirmed-exit'
    });
    realtime?.emitCameraDetection({
      lotId: lot._id,
      managerId: lot.managerId,
      detectionId: detection._id,
      reviewStatus: detection.reviewStatus,
      matchResult: detection.matchResult
    });

    res.json({ detection, session });
  })
);

router.post(
  '/detections/:detectionId/reject',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const { detectionId } = req.params;
    const note = String(req.body.note || '').trim();
    if (!isValidObjectId(detectionId)) throw new HttpError(400, 'Invalid detection ID.');

    const detection = await CameraDetection.findById(detectionId);
    if (!detection) throw new HttpError(404, 'Camera detection not found.');

    const lot = await Lot.findById(detection.lotId);
    if (!lot || !lot.managerId.equals(req.user._id)) {
      throw new HttpError(403, 'You can only review detections for lots you manage.');
    }
    if (detection.reviewStatus !== 'needs_review') {
      throw new HttpError(409, `Detection already resolved (${detection.reviewStatus}).`);
    }

    detection.reviewStatus = 'rejected';
    detection.managerDecision = {
      decidedBy: req.user._id,
      decidedAt: new Date(),
      note,
      confirmedSessionId: null
    };
    detection.auditLog.push({
      action: 'manager_rejected_detection',
      actorId: req.user._id,
      actorRole: 'manager',
      at: new Date(),
      details: `Manager dismissed detection without altering any session.${note ? ` Note: ${note}` : ''}`
    });
    await detection.save();

    req.app.get('realtime')?.emitCameraDetection({
      lotId: lot._id,
      managerId: lot.managerId,
      detectionId: detection._id,
      reviewStatus: detection.reviewStatus,
      matchResult: detection.matchResult
    });

    res.json({ detection });
  })
);

// Data retention cleanup: purge resolved camera detections older than retention policy
router.delete(
  '/detections/purge',
  requireAuth,
  requireRole('manager'),
  asyncHandler(async (req, res) => {
    const ownedLots = await Lot.find({ managerId: req.user._id }).lean();
    let targetLots = ownedLots;

    if (req.query.lotId) {
      if (!isValidObjectId(req.query.lotId)) throw new HttpError(400, 'Invalid lotId.');
      targetLots = ownedLots.filter(l => String(l._id) === req.query.lotId);
      if (!targetLots.length) throw new HttpError(403, 'You can only purge detections for lots you manage.');
    }

    let deletedCount = 0;
    for (const lot of targetLots) {
      const days = req.query.olderThanDays !== undefined
        ? Math.max(0, Number(req.query.olderThanDays))
        : (lot.cameraConfig?.retentionDays ?? 30);
      const cutoff = new Date(Date.now() - days * 86400 * 1000);
      const resDel = await CameraDetection.deleteMany({
        lotId: lot._id,
        reviewStatus: { $in: ['auto_closed', 'confirmed', 'rejected'] },
        detectedAt: { $lte: cutoff }
      });
      deletedCount += resDel.deletedCount || 0;
    }

    res.json({ purged: deletedCount });
  })
);

export default router;
