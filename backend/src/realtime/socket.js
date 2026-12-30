import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { authenticateToken } from '../middleware/auth.js';
import { Lot } from '../models/Lot.js';
import { isValidObjectId } from '../utils/validation.js';

function getAllowedOrigins() {
  const origins = new Set([env.corsOrigin]);
  if (!env.isProd && env.corsOrigin) {
    if (env.corsOrigin.includes('://localhost')) {
      origins.add(env.corsOrigin.replace('://localhost', '://127.0.0.1'));
    } else if (env.corsOrigin.includes('://127.0.0.1')) {
      origins.add(env.corsOrigin.replace('://127.0.0.1', '://localhost'));
    }
  }
  return [...origins];
}

export function attachRealtime(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: getAllowedOrigins(),
      methods: ['GET', 'POST']
    }
  });

  // Authenticate every socket connection via verified server JWT + DB user record
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required.'));
      const user = await authenticateToken(token);
      socket.user = user;
      return next();
    } catch {
      return next(new Error('Invalid or expired socket authentication.'));
    }
  });

  io.on('connection', socket => {
    socket.join(`user:${socket.user._id}`);
    if (socket.user.role === 'manager') {
      socket.join(`manager:${socket.user._id}`);
    }

    socket.on('lot:join', async (lotId, ack) => {
      try {
        if (!isValidObjectId(lotId)) {
          if (ack) ack({ ok: false, error: 'Invalid lot ID.' });
          return;
        }
        const lot = await Lot.findById(lotId).lean();
        if (!lot) {
          if (ack) ack({ ok: false, error: 'Lot not found.' });
          return;
        }

        // Enforce room access permissions on the backend
        if (socket.user.role === 'manager') {
          if (String(lot.managerId) !== String(socket.user._id)) {
            if (ack) ack({ ok: false, error: 'Forbidden: you do not manage this lot.' });
            return;
          }
        } else if (!lot.isActive) {
          if (ack) ack({ ok: false, error: 'Lot is not currently active.' });
          return;
        }

        // Leave prior lot rooms so events remain scoped to the active lot
        for (const room of socket.rooms) {
          if (room.startsWith('lot:')) socket.leave(room);
        }
        socket.join(`lot:${lotId}`);
        if (ack) ack({ ok: true, lotId });
      } catch {
        if (ack) ack({ ok: false, error: 'Failed to join lot updates.' });
      }
    });
  });

  return {
    emitLotChanged({ lotId, managerId, reason, affectedUserIds = [] }) {
      const payload = {
        eventId: crypto.randomUUID(),
        lotId: lotId ? String(lotId) : null,
        reason,
        at: Date.now()
      };
      if (lotId) io.to(`lot:${lotId}`).emit('lot:updated', payload);
      if (managerId) io.to(`manager:${managerId}`).emit('lots:changed', payload);
      for (const userId of new Set(affectedUserIds.filter(Boolean).map(String))) {
        io.to(`user:${userId}`).emit('sessions:updated', payload);
      }
      // Notify connected drivers when public lot list/availability changes (contains no private info)
      io.emit('lots:public-refresh', { eventId: payload.eventId, lotId: payload.lotId, reason, at: payload.at });
    },

    emitSessionChanged({ lotId, managerId, userId, reason }) {
      const payload = {
        eventId: crypto.randomUUID(),
        lotId: String(lotId),
        reason,
        at: Date.now()
      };
      io.to(`lot:${lotId}`).emit('lot:updated', payload);
      if (managerId) io.to(`manager:${managerId}`).emit('sessions:updated', payload);
      if (userId) io.to(`user:${userId}`).emit('sessions:updated', payload);
      io.emit('lots:public-refresh', { eventId: payload.eventId, lotId: payload.lotId, reason, at: payload.at });
    },

    emitCameraDetection({ lotId, managerId, detectionId, reviewStatus, matchResult }) {
      // Camera detection logs and plate text are strictly restricted to the owning Manager room
      if (!managerId) return;
      io.to(`manager:${managerId}`).emit('camera:detection', {
        lotId: String(lotId),
        detectionId: String(detectionId),
        reviewStatus,
        matchResult,
        at: Date.now()
      });
    }
  };
}
