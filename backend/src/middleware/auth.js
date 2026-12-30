import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Lot } from '../models/Lot.js';
import { isValidObjectId } from '../utils/validation.js';

export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function signToken(user) {
  // Only store subject ID; role is always loaded from the trusted database record
  return jwt.sign({ sub: String(user._id) }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

export async function authenticateToken(token) {
  const payload = jwt.verify(token, env.jwtSecret);
  const user = await User.findById(payload.sub);
  if (!user) {
    throw new HttpError(401, 'Invalid or expired session.');
  }
  return user;
}

export async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const [scheme, token] = authHeader.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return next(new HttpError(401, 'Authentication required.'));
    }
    req.user = await authenticateToken(token);
    return next();
  } catch {
    return next(new HttpError(401, 'Invalid or expired authentication token.'));
  }
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new HttpError(401, 'Authentication required.'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, `Access forbidden: requires ${roles.join(' or ')} role.`));
    }
    return next();
  };
}

export async function requireOwnedLot(req, _res, next) {
  try {
    const lotId = req.params.lotId || req.body.lotId;
    if (!isValidObjectId(lotId)) {
      return next(new HttpError(400, 'Invalid parking lot ID.'));
    }
    const lot = await Lot.findById(lotId);
    if (!lot) {
      return next(new HttpError(404, 'Parking lot not found.'));
    }
    if (!lot.managerId.equals(req.user._id)) {
      return next(new HttpError(403, 'You can only manage parking lots that you own.'));
    }
    req.lot = lot;
    return next();
  } catch (err) {
    return next(err);
  }
}
