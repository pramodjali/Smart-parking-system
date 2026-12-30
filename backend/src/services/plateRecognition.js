import { env } from '../config/env.js';
import { HttpError } from '../middleware/auth.js';
import { ParkingSession } from '../models/ParkingSession.js';
import { ParkingSpace } from '../models/ParkingSpace.js';
import { CameraDetection } from '../models/CameraDetection.js';
import { normalizeAndValidatePlate } from '../utils/validation.js';

/**
 * Calls the configured backend ANPR provider (Plate Recognizer API / local Snapshot SDK)
 * with a captured exit-camera image. Never simulates detections when unconfigured.
 */
export async function recognizePlateFromImage({ imageBase64, cameraId }) {
  const apiKey = env.plateRecognizerApiKey || process.env.PLATE_RECOGNIZER_API_KEY || '';
  const apiUrl = env.plateRecognizerApiUrl || process.env.PLATE_RECOGNIZER_API_URL || 'https://api.platerecognizer.com/v1/plate-reader/';

  if (!apiKey) {
    throw new HttpError(
      503,
      'Plate recognition provider is not configured. Set PLATE_RECOGNIZER_API_KEY in backend/.env to enable image recognition.'
    );
  }

  const cleanB64 = String(imageBase64 || '').replace(/^data:image\/\w+;base64,/, '').trim();
  if (!cleanB64) {
    throw new HttpError(400, 'Captured camera image data (imageBase64) is required.');
  }

  const form = new FormData();
  const buffer = Buffer.from(cleanB64, 'base64');
  form.append('upload', new Blob([buffer], { type: 'image/jpeg' }), 'exit-frame.jpg');
  form.append('regions', 'in');
  if (cameraId) form.append('camera_id', cameraId);

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { Authorization: `Token ${apiKey}` },
    body: form
  });

  if (!response.ok) {
    throw new HttpError(502, `Plate recognition provider returned HTTP ${response.status}.`);
  }

  const data = await response.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  if (!results.length) {
    return { rawPlateText: '', confidence: 0, candidates: [] };
  }

  const top = results[0];
  return {
    rawPlateText: String(top.plate || '').toUpperCase(),
    confidence: Math.min(1, Math.max(0, Number(top.score ?? 0))),
    candidates: results.map(r => ({
      plate: String(r.plate || '').toUpperCase(),
      score: Math.min(1, Math.max(0, Number(r.score ?? 0)))
    }))
  };
}

/**
 * Evaluates a real exit-camera plate detection against active sessions in the configured lot.
 * - Confident unique match >= threshold: atomically ends session (exitSource: 'camera_auto'), frees space, emits realtime updates.
 * - Low-confidence, unreadable, ambiguous, or unmatched: records detection with reviewStatus: 'needs_review' for Manager action.
 */
export async function processExitDetection({
  lot,
  cameraId,
  provider,
  rawPlateText,
  confidence,
  detectedAt = new Date(),
  candidates = [],
  realtime = null
}) {
  const safeConfidence = Math.min(1, Math.max(0, Number(confidence ?? 0)));
  const threshold = Number(lot.cameraConfig?.confidenceThreshold ?? 0.85);
  const rawClean = String(rawPlateText || '').trim().toUpperCase();
  const normalizedPlate = normalizeAndValidatePlate(rawClean);
  const eventTime = detectedAt ? new Date(detectedAt) : new Date();

  const activeSessions = await ParkingSession.find({ lotId: lot._id, status: 'active' }).lean();

  let matchResult = 'unmatched';
  let reviewStatus = 'needs_review';
  let matchedSessionId = null;
  let suggestedSessionIds = [];
  let auditDetails = '';

  if (!rawClean || !normalizedPlate) {
    matchResult = 'unreadable';
    reviewStatus = 'needs_review';
    auditDetails = `Unreadable or non-standard plate output "${rawClean || '(empty)'}" at ${Math.round(safeConfidence * 100)}% confidence.`;
  } else {
    // Check if ANPR candidates match multiple distinct active vehicles in the lot
    const candidateNormalized = new Set(
      candidates.map(c => normalizeAndValidatePlate(c.plate)).filter(Boolean)
    );
    candidateNormalized.add(normalizedPlate);
    const candidateMatches = activeSessions.filter(s => candidateNormalized.has(s.registration));
    const exactMatches = activeSessions.filter(s => s.registration === normalizedPlate);

    if (exactMatches.length > 1 || candidateMatches.length > 1) {
      matchResult = 'ambiguous';
      reviewStatus = 'needs_review';
      suggestedSessionIds = (candidateMatches.length > 1 ? candidateMatches : exactMatches).map(s => s._id);
      auditDetails = `Ambiguous detection matching ${suggestedSessionIds.length} active sessions; queued for Manager review.`;
    } else if (exactMatches.length === 1) {
      const target = exactMatches[0];
      if (safeConfidence < threshold) {
        matchResult = 'low_confidence';
        reviewStatus = 'needs_review';
        suggestedSessionIds = [target._id];
        auditDetails = `Confidence ${Math.round(safeConfidence * 100)}% is below threshold ${Math.round(threshold * 100)}%; session ${target.registration} not auto-closed.`;
      } else {
        // Atomically close the matching active session and release its space
        const closedSession = await ParkingSession.findOneAndUpdate(
          { _id: target._id, status: 'active' },
          {
            $set: {
              status: 'completed',
              exitedAt: eventTime,
              exitSource: 'camera_auto'
            }
          },
          { new: true }
        );

        if (closedSession) {
          if (closedSession.spaceId) {
            await ParkingSpace.updateOne(
              { _id: closedSession.spaceId, activeSessionId: closedSession._id },
              { $set: { status: 'available', activeSessionId: null } }
            );
          }
          matchResult = 'matched_auto';
          reviewStatus = 'auto_closed';
          matchedSessionId = closedSession._id;
          auditDetails = `Auto-closed session ${closedSession.registration} in space ${closedSession.spaceLabelSnapshot} at ${Math.round(safeConfidence * 100)}% confidence.`;
        } else {
          matchResult = 'unmatched';
          reviewStatus = 'needs_review';
          auditDetails = 'Matching session was already closed before camera processing completed.';
        }
      }
    } else {
      matchResult = 'unmatched';
      reviewStatus = 'needs_review';
      // Provide optional last-4-digit hints strictly for Manager review (never auto-closed)
      const tailDigits = normalizedPlate.slice(-4);
      suggestedSessionIds = activeSessions
        .filter(s => s.registration.endsWith(tailDigits))
        .map(s => s._id);
      auditDetails = `No active session matched ${normalizedPlate} in ${lot.name}.`;
    }
  }

  const detection = await CameraDetection.create({
    lotId: lot._id,
    lotNameSnapshot: lot.name,
    cameraId,
    provider,
    rawPlateText: rawClean,
    normalizedPlate,
    confidence: safeConfidence,
    thresholdUsed: threshold,
    detectedAt: eventTime,
    matchResult,
    reviewStatus,
    matchedSessionId,
    suggestedSessionIds,
    auditLog: [
      {
        action: reviewStatus === 'auto_closed' ? 'camera_auto_checkout' : 'queued_for_review',
        actorRole: 'camera',
        at: new Date(),
        details: auditDetails
      }
    ]
  });

  if (matchedSessionId) {
    const closed = await ParkingSession.findByIdAndUpdate(
      matchedSessionId,
      { $set: { exitDetectionId: detection._id } },
      { new: true }
    );
    realtime?.emitSessionChanged({
      lotId: lot._id,
      managerId: lot.managerId,
      userId: closed?.userId || null,
      reason: 'camera-auto-exit'
    });
  }

  realtime?.emitCameraDetection({
    lotId: lot._id,
    managerId: lot.managerId,
    detectionId: detection._id,
    reviewStatus: detection.reviewStatus,
    matchResult: detection.matchResult
  });

  return detection;
}
