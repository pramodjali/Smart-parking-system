import mongoose from 'mongoose';

const parkingSessionSchema = new mongoose.Schema(
  {
    lotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lot', required: true, index: true },
    lotNameSnapshot: { type: String, required: true, trim: true },
    spaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingSpace', default: null },
    spaceLabelSnapshot: { type: String, required: true, trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    driverNameSnapshot: { type: String, default: 'Walk-in Driver', trim: true },
    registration: { type: String, required: true, trim: true, uppercase: true },
    vehicleType: { type: String, enum: ['two', 'four'], required: true },
    fuelType: { type: String, enum: ['petrol', 'diesel'], required: true },
    mileageKmPerL: { type: Number, required: true, min: 1, max: 150 },
    distanceMetersSnapshot: { type: Number, required: true, min: 0 },
    smartDistanceKm: { type: Number, required: true, min: 0 },
    traditionalDistanceKm: { type: Number, required: true, min: 0 },
    distanceSavedKm: { type: Number, required: true, min: 0 },
    fuelUsedL: { type: Number, required: true, min: 0 },
    traditionalFuelL: { type: Number, required: true, min: 0 },
    fuelSavedL: { type: Number, required: true, min: 0 },
    co2Kg: { type: Number, required: true, min: 0 },
    traditionalCo2Kg: { type: Number, required: true, min: 0 },
    co2AvoidedKg: { type: Number, required: true, min: 0 },
    emissionFactorKgPerL: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['active', 'completed'], required: true, default: 'active', index: true },
    enteredAt: { type: Date, required: true, default: Date.now },
    exitedAt: { type: Date, default: null },
    exitSource: { type: String, enum: ['driver', 'camera_auto', 'manager_confirmed', null], default: null },
    exitDetectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'CameraDetection', default: null },
    createdByRole: { type: String, enum: ['user', 'manager'], required: true }
  },
  { timestamps: true }
);

// Prevent two simultaneous active sessions from claiming the same space or double-parking the same plate in a lot
parkingSessionSchema.index(
  { spaceId: 1 },
  { unique: true, partialFilterExpression: { status: 'active', spaceId: { $type: 'objectId' } } }
);
parkingSessionSchema.index(
  { lotId: 1, registration: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } }
);

parkingSessionSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.__v;
    return ret;
  }
});

export const ParkingSession = mongoose.model('ParkingSession', parkingSessionSchema);
