import crypto from 'node:crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { ManagerInvite } from '../models/ManagerInvite.js';
import { HttpError, requireAuth, signToken } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { isValidEmail } from '../utils/validation.js';

const router = express.Router();
const googleClient = env.googleClientId ? new OAuth2Client(env.googleClientId) : null;

router.get('/config', (_req, res) => {
  res.json({
    googleEnabled: Boolean(env.googleClientId),
    googleClientId: env.googleClientId || null
  });
});

// Public registration is strictly restricted to Driver ('user') accounts.
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (req.body.role !== undefined && req.body.role !== 'user') {
      throw new HttpError(403, 'Public sign-up is restricted to Driver accounts. Manager accounts require administrator setup.');
    }
    if (name.length < 2 || name.length > 80) {
      throw new HttpError(400, 'Name must be between 2 and 80 characters.');
    }
    if (!isValidEmail(email)) {
      throw new HttpError(400, 'Enter a valid email address.');
    }
    if (password.length < 6 || password.length > 100) {
      throw new HttpError(400, 'Password must be between 6 and 100 characters.');
    }

    const existing = await User.findOne({ email });
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      passwordHash,
      authProvider: 'local',
      role: 'user'
    });
    const token = signToken(user);

    res.status(201).json({ token, user: user.toJSON() });
  })
);

router.post(
  '/google',
  asyncHandler(async (req, res) => {
    const activeClientId = env.googleClientId || process.env.GOOGLE_CLIENT_ID || '';
    if (!activeClientId) {
      throw new HttpError(
        503,
        'Google Sign-In is not configured on the server. Set GOOGLE_CLIENT_ID in backend/.env.'
      );
    }

    const idToken = String(req.body.idToken || '').trim();
    if (!idToken) {
      throw new HttpError(400, 'Google ID token is required.');
    }

    let payload;
    try {
      const verifier = googleClient || new OAuth2Client(activeClientId);
      const ticket = await verifier.verifyIdToken({ idToken, audience: activeClientId });
      payload = ticket.getPayload();
    } catch {
      throw new HttpError(401, 'Invalid or expired Google identity token.');
    }

    if (!payload?.email || !payload.email_verified) {
      throw new HttpError(401, 'Google account email must be verified.');
    }

    const email = payload.email.toLowerCase();
    let user = await User.findOne({ email });

    if (user) {
      if (user.role === 'manager') {
        throw new HttpError(403, 'Manager accounts cannot sign in with Google OAuth. Use your Manager password.');
      }
      if (!user.googleSub && payload.sub) {
        user.googleSub = payload.sub;
        await user.save();
      }
    } else {
      user = await User.create({
        name: String(payload.name || email.split('@')[0]).slice(0, 80),
        email,
        passwordHash: null,
        authProvider: 'google',
        googleSub: payload.sub || null,
        role: 'user'
      });
    }

    const token = signToken(user);
    res.json({ token, user: user.toJSON() });
  })
);

// Server-verified Manager invitation onboarding (restricted to admin-approved emails)
router.post(
  '/accept-invite',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim();
    const password = String(req.body.password || '');
    const inviteToken = String(req.body.inviteToken || '').trim();

    if (!isValidEmail(email) || !inviteToken) {
      throw new HttpError(400, 'Approved email and invite token are required.');
    }
    if (name.length < 2 || name.length > 80) {
      throw new HttpError(400, 'Name must be between 2 and 80 characters.');
    }
    if (password.length < 8 || password.length > 100) {
      throw new HttpError(400, 'Manager password must be at least 8 characters.');
    }

    const tokenHash = crypto.createHash('sha256').update(inviteToken).digest('hex');
    const invite = await ManagerInvite.findOne({
      email,
      tokenHash,
      usedAt: null,
      expiresAt: { $gt: new Date() }
    });

    if (!invite) {
      throw new HttpError(403, 'Invalid, expired, or unapproved Manager invitation.');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let user = await User.findOne({ email });
    if (user) {
      user.name = name;
      user.passwordHash = passwordHash;
      user.role = 'manager';
      user.authProvider = 'local';
      await user.save();
    } else {
      user = await User.create({
        name,
        email,
        passwordHash,
        authProvider: 'local',
        role: 'manager'
      });
    }

    invite.usedAt = new Date();
    await invite.save();

    const token = signToken(user);
    res.status(201).json({ token, user: user.toJSON() });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !password) {
      throw new HttpError(400, 'Email and password are required.');
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      throw new HttpError(401, 'Invalid email or password.');
    }
    if (!user.passwordHash) {
      throw new HttpError(401, 'This account uses Google Sign-In. Please continue with Google.');
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const token = signToken(user);
    res.json({ token, user: user.toJSON() });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user.toJSON() });
  })
);

router.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || '').trim();
    if (name.length < 2 || name.length > 80) {
      throw new HttpError(400, 'Name must be between 2 and 80 characters.');
    }
    req.user.name = name;
    await req.user.save();
    res.json({ user: req.user.toJSON() });
  })
);

export default router;
