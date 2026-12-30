import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import lotRoutes from './routes/lots.js';
import spaceRoutes from './routes/spaces.js';
import sessionRoutes from './routes/sessions.js';
import analyticsRoutes from './routes/analytics.js';
import simulationRoutes from './routes/simulations.js';
import cameraRoutes from './routes/camera.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigin, credentials: false }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'ecopark-api' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/lots', lotRoutes);
  app.use('/api/lots', spaceRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/simulations', simulationRoutes);
  app.use('/api/camera', cameraRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use(errorHandler);
  return app;
}
