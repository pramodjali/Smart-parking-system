import mongoose from 'mongoose';

const parkingSpaceSchema = new mongoose.Schema(
  {
    lotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lot', required: true, index: true },
    label: { type: String, required: true, trim: true, uppercase: true, maxlength: 16 },
    row: { type: Number, required: true, min: 0, max: 29 },
    col: { type: Number, required: true, min: 0, max: 29 },
    vehicleType: { type: String, enum: ['two', 'four', 'any'], required: true, default: 'four' },
    status: {
      type: String,
      enum: ['available', 'occupied', 'reserved', 'maintenance'],
      required: true,
      default: 'available'
    },
    distanceMeters: { type: Number, required: true, min: 0 },
    activeSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingSession', default: null }
  },
  { timestamps: true }
);

parkingSpaceSchema.index({ lotId: 1, label: 1 }, { unique: true });
parkingSpaceSchema.index({ lotId: 1, row: 1, col: 1 }, { unique: true });

parkingSpaceSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.__v;
    return ret;
  }
});

export const ParkingSpace = mongoose.model('ParkingSpace', parkingSpaceSchema);
