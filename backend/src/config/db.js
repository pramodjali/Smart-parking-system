import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from './env.js';

let memoryServer = null;

/**
 * Connects Mongoose to persistent MongoDB via MONGODB_URI.
 * Uses MongoMemoryServer exclusively when NODE_ENV === 'test'.
 */
export async function connectDb(overrideUri = '') {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if ((process.env.NODE_ENV === 'test' || env.isTest) && !overrideUri) {
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    console.log('Connected to isolated MongoMemoryServer (test)');
    return mongoose.connection;
  }

  const targetUri = overrideUri || env.mongodbUri;
  if (!targetUri) {
    throw new Error('MONGODB_URI is not configured. Set MONGODB_URI in backend/.env.');
  }

  await mongoose.connect(targetUri, { serverSelectionTimeoutMS: 5000 });
  console.log('Connected to persistent MongoDB');
  return mongoose.connection;
}

export async function disconnectDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
