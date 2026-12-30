import mongoose from 'mongoose';

const auditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, enum: ['system', 'camera', 'manager'], required: true },
    at: { type: Date, required: true, default: Date.now },
    details: { type: String, default: '', trim: true }
  },
  { _id: false }
);

const cameraDetectionSchema = new mongoose.Schema(
  {
    lotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lot', required: true, index: true },
    lotNameSnapshot: { type: String, required: true, trim: true },
    cameraId: { type: String, required: true, trim: true, index: true },
    provider: { type: String, enum: ['plate_recognizer', 'webhook_anpr'], required: true },
    rawPlateText: { type: String, default: '', trim: true, maxlength: 40 },
    normalizedPlate: { type: String, default: null, trim: true, uppercase: true, index: true },
    confidence: { type: Number, required: true, min: 0, max: 1 },
    thresholdUsed: { type: Number, required: true, min: 0, max: 1 },
    detectedAt: { type: Date, required: true, default: Date.now, index: true },
    matchResult: {
      type: String,
      enum: ['matched_auto', 'low_confidence', 'unreadable', 'ambiguous', 'unmatched'],
      required: true,
      index: true
    },
    reviewStatus: {
      type: String,
      enum: ['auto_closed', 'needs_review', 'confirmed', 'rejected'],
      required: true,
      index: true
    },
    matchedSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingSession', default: null },
    suggestedSessionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ParkingSession' }],
    managerDecision: {
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      decidedAt: { type: Date, default: null },
      note: { type: String, default: '', trim: true, maxlength: 300 },
      confirmedSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingSession', default: null }
    },
    auditLog: { type: [auditEntrySchema], default: [] }
  },
  { timestamps: true }
);

cameraDetectionSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.__v;
    return ret;
  }
});

export const CameraDetection = mongoose.model('CameraDetection', cameraDetectionSchema);
