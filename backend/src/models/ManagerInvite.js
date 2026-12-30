import mongoose from 'mongoose';

const managerInviteSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const ManagerInvite = mongoose.model('ManagerInvite', managerInviteSchema);
