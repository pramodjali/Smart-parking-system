import mongoose from 'mongoose';

const lotSchema = new mongoose.Schema(
  {
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    description: { type: String, default: '', trim: true, maxlength: 300 },
    rows: { type: Number, required: true, min: 1, max: 30 },
    cols: { type: Number, required: true, min: 1, max: 30 },
    entrance: {
      row: { type: Number, required: true, min: 0 },
      col: { type: Number, required: true, min: 0 },
      label: { type: String, default: 'Main Entrance', trim: true, maxlength: 50 }
    },
    baseMeters: { type: Number, default: 18, min: 1, max: 500 },
    rowStepMeters: { type: Number, default: 16, min: 1, max: 200 },
    colStepMeters: { type: Number, default: 6, min: 1, max: 200 },
    isActive: { type: Boolean, default: true },
    cameraConfig: {
      cameraId: { type: String, default: '', trim: true, maxlength: 60 },
      cameraName: { type: String, default: 'Exit ANPR Camera', trim: true, maxlength: 80 },
      enabled: { type: Boolean, default: false },
      provider: { type: String, enum: ['plate_recognizer', 'webhook_anpr'], default: 'plate_recognizer' },
      confidenceThreshold: { type: Number, default: 0.85, min: 0.1, max: 0.99 },
      retentionDays: { type: Number, default: 30, min: 1, max: 3650 }
    }
  },
  { timestamps: true }
);

lotSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.__v;
    return ret;
  }
});

export const Lot = mongoose.model('Lot', lotSchema);
