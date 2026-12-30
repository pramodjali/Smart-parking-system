import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, default: null, select: false },
    authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
    googleSub: { type: String, default: null, index: true },
    role: { type: String, enum: ['manager', 'user'], required: true, default: 'user' }
  },
  { timestamps: true }
);

userSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.passwordHash;
    delete ret.googleSub;
    delete ret.__v;
    return ret;
  }
});

export const User = mongoose.model('User', userSchema);
