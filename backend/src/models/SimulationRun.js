import mongoose from 'mongoose';

const simulationRunSchema = new mongoose.Schema(
  {
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    lotId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lot', default: null },
    lotNameSnapshot: { type: String, default: 'Custom Lot Model', trim: true },
    vehicleCount: { type: Number, required: true, min: 1, max: 1000 },
    occupancyPct: { type: Number, required: true, min: 1, max: 100 },
    assumptions: {
      lotCapacity: { type: Number, required: true, min: 1 },
      avgMileageKmPerL: { type: Number, required: true, min: 1 },
      fuelType: { type: String, enum: ['petrol', 'diesel'], required: true },
      emissionFactorKgPerL: { type: Number, required: true },
      smartDistanceModel: { type: String, required: true },
      traditionalDistanceModel: { type: String, required: true },
      disclaimer: { type: String, required: true }
    },
    results: {
      smartAvgDistanceKm: { type: Number, required: true },
      traditionalAvgDistanceKm: { type: Number, required: true },
      totalSmartDistanceKm: { type: Number, required: true },
      totalTraditionalDistanceKm: { type: Number, required: true },
      reductionPct: { type: Number, required: true },
      smartFuelL: { type: Number, required: true },
      traditionalFuelL: { type: Number, required: true },
      fuelSavedL: { type: Number, required: true },
      smartCo2Kg: { type: Number, required: true },
      traditionalCo2Kg: { type: Number, required: true },
      co2AvoidedKg: { type: Number, required: true }
    }
  },
  { timestamps: true }
);

simulationRunSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.__v;
    return ret;
  }
});

export const SimulationRun = mongoose.model('SimulationRun', simulationRunSchema);
