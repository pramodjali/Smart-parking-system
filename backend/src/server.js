import http from 'node:http';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { attachRealtime } from './realtime/socket.js';

async function start() {
  await connectDb();
  const app = createApp();
  const httpServer = http.createServer(app);
  const realtime = attachRealtime(httpServer);
  app.set('realtime', realtime);

  httpServer.listen(env.port, () => {
    console.log(`EcoPark API & Socket.IO listening on http://localhost:${env.port}`);
  });
}

start().catch(err => {
  console.error('Failed to start EcoPark API:', err.message);
  console.error('Check MONGODB_URI in backend/.env and ensure MongoDB is running (e.g. docker compose up -d).');
  process.exit(1);
});
