import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';
const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required in production.');
}
if (!isTest && !process.env.MONGODB_URI) {
  throw new Error(
    'MONGODB_URI environment variable is required. Copy backend/.env.example to backend/.env and start MongoDB (e.g. docker compose up -d).'
  );
}

// Ephemeral fallback only when running automated tests or local dev without JWT_SECRET in .env
const ephemeralSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isTest,
  isProd,
  port: Number(process.env.PORT) || 4000,
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || ephemeralSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  plateRecognizerApiKey: process.env.PLATE_RECOGNIZER_API_KEY || '',
  plateRecognizerApiUrl: process.env.PLATE_RECOGNIZER_API_URL || 'https://api.platerecognizer.com/v1/plate-reader/',
  cameraWebhookSecret: process.env.CAMERA_WEBHOOK_SECRET || ''
};
