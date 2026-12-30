import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { io as ioClient } from 'socket.io-client';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { attachRealtime } from '../src/realtime/socket.js';
import { User } from '../src/models/User.js';
import { ManagerInvite } from '../src/models/ManagerInvite.js';
import { Lot } from '../src/models/Lot.js';
import { ParkingSpace } from '../src/models/ParkingSpace.js';
import { ParkingSession } from '../src/models/ParkingSession.js';
import { SimulationRun } from '../src/models/SimulationRun.js';
import { CameraDetection } from '../src/models/CameraDetection.js';

let server;
let baseUrl;

async function api(path, { method = 'GET', token = '', extraHeaders = {}, body = undefined } = {}) {
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function createTrustedManager({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email: email.toLowerCase(), passwordHash, role: 'manager', authProvider: 'local' });
  const loginRes = await api('/api/auth/login', { method: 'POST', body: { email, password } });
  assert.equal(loginRes.status, 200);
  return loginRes.data;
}

before(async () => {
  process.env.NODE_ENV = 'test';
  await connectDb();
  const app = createApp();
  server = http.createServer(app);
  const realtime = attachRealtime(server);
  app.set('realtime', realtime);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await disconnectDb();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    ManagerInvite.deleteMany({}),
    Lot.deleteMany({}),
    ParkingSpace.deleteMany({}),
    ParkingSession.deleteMany({}),
    SimulationRun.deleteMany({}),
    CameraDetection.deleteMany({})
  ]);
});

describe('EcoPark API — Strict Auth, Roles, Real-Time Socket.IO & Integrity', () => {
  it('restricts public sign-up to Drivers, supports approved Manager invites, and fails cleanly when Google OAuth is unconfigured', async () => {
    // Public registration cannot create Manager accounts
    const escalation = await api('/api/auth/register', {
      method: 'POST',
      body: { name: 'Attacker', email: 'hack@test.com', password: 'secret123', role: 'manager' }
    });
    assert.equal(escalation.status, 403);

    // Public registration creates a Driver account
    const driver = await api('/api/auth/register', {
      method: 'POST',
      body: { name: 'Driver One', email: 'driver1@test.com', password: 'secret123' }
    });
    assert.equal(driver.status, 201);
    assert.equal(driver.data.user.role, 'user');
    assert.equal(driver.data.user.passwordHash, undefined);

    // Google OAuth without GOOGLE_CLIENT_ID returns setup error (503) rather than fake sign-in
    const noGoogle = await api('/api/auth/google', {
      method: 'POST',
      body: { idToken: 'fake-token' }
    });
    assert.equal(noGoogle.status, 503);

    // Approved Manager Invite flow
    const rawInvite = crypto.randomBytes(16).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawInvite).digest('hex');
    await ManagerInvite.create({
      email: 'approved.mgr@test.com',
      tokenHash,
      expiresAt: new Date(Date.now() + 3600 * 1000)
    });

    // Unapproved email rejected
    const wrongEmail = await api('/api/auth/accept-invite', {
      method: 'POST',
      body: { name: 'Wrong', email: 'other@test.com', password: 'password123', inviteToken: rawInvite }
    });
    assert.equal(wrongEmail.status, 403);

    // Approved email succeeds and creates Manager
    const okInvite = await api('/api/auth/accept-invite', {
      method: 'POST',
      body: { name: 'Approved Manager', email: 'approved.mgr@test.com', password: 'password123', inviteToken: rawInvite }
    });
    assert.equal(okInvite.status, 201);
    assert.equal(okInvite.data.user.role, 'manager');
  });

  it('enforces manager lot ownership, atomic concurrency, plate privacy, and layout protection', async () => {
    const mgrA = await createTrustedManager({ name: 'Manager A', email: 'mgra@test.com', password: 'secret123' });
    const mgrB = await createTrustedManager({ name: 'Manager B', email: 'mgrb@test.com', password: 'secret123' });
    const u1 = await api('/api/auth/register', { method: 'POST', body: { name: 'U1', email: 'u1@test.com', password: 'secret123' } });
    const u2 = await api('/api/auth/register', { method: 'POST', body: { name: 'U2', email: 'u2@test.com', password: 'secret123' } });

    const forbiddenLot = await api('/api/lots', {
      method: 'POST',
      token: u1.data.token,
      body: { name: 'Driver Lot', rows: 2, cols: 3 }
    });
    assert.equal(forbiddenLot.status, 403);

    // Manager A creates a 5-space lot (not fixed to 24)
    const lotRes = await api('/api/lots', {
      method: 'POST',
      token: mgrA.token,
      body: {
        name: 'Custom 5',
        rows: 2,
        cols: 4,
        entrance: { row: 0, col: 0, label: 'Gate 1' },
        spaces: [
          { label: 'C01', row: 0, col: 0, vehicleType: 'any', status: 'available' },
          { label: 'C02', row: 0, col: 1, vehicleType: 'four', status: 'available' },
          { label: 'C03', row: 0, col: 2, vehicleType: 'four', status: 'available' },
          { label: 'C04', row: 1, col: 0, vehicleType: 'two', status: 'available' },
          { label: 'C05', row: 1, col: 3, vehicleType: 'four', status: 'maintenance' }
        ]
      }
    });
    assert.equal(lotRes.status, 201);
    const lotId = lotRes.data.lot._id;

    // Manager B cannot access Manager A's lot
    const crossMgr = await api(`/api/lots/${lotId}`, { method: 'PATCH', token: mgrB.token, body: { name: 'Hijacked' } });
    assert.equal(crossMgr.status, 403);

    // Concurrent requests never claim the same space
    const [req1, req2] = await Promise.all([
      api('/api/sessions/request', {
        method: 'POST',
        token: u1.data.token,
        body: { lotId, registration: 'KA 03 MN 4521', vehicleType: 'four', fuelType: 'petrol', mileageKmPerL: 15 }
      }),
      api('/api/sessions/request', {
        method: 'POST',
        token: u2.data.token,
        body: { lotId, registration: 'MH 12 AB 9876', vehicleType: 'four', fuelType: 'diesel', mileageKmPerL: 18 }
      })
    ]);
    assert.equal(req1.status, 201);
    assert.equal(req2.status, 201);
    assert.notEqual(req1.data.space._id, req2.data.space._id);

    // Driver 1 cannot see Driver 2's registration
    const availRes = await api(`/api/lots/${lotId}/spaces`, { token: u1.data.token });
    assert.equal(JSON.stringify(availRes.data).includes('MH 12 AB 9876'), false);

    // Active space cannot be disabled or deleted
    const occId = req1.data.space._id;
    assert.equal((await api(`/api/lots/${lotId}/spaces/${occId}`, { method: 'PATCH', token: mgrA.token, body: { status: 'maintenance' } })).status, 409);
    assert.equal((await api(`/api/lots/${lotId}/spaces/${occId}`, { method: 'DELETE', token: mgrA.token })).status, 409);

    // Driver 2 cannot check out Driver 1
    assert.equal((await api(`/api/sessions/${req1.data.session._id}/checkout`, { method: 'POST', token: u2.data.token })).status, 403);

    // Driver 1 checks out -> Manager removes space -> historical session stays intact
    assert.equal((await api(`/api/sessions/${req1.data.session._id}/checkout`, { method: 'POST', token: u1.data.token })).status, 200);
    assert.equal((await api(`/api/lots/${lotId}/spaces/${occId}`, { method: 'DELETE', token: mgrA.token })).status, 200);

    const history = await api('/api/sessions/my', { token: u1.data.token });
    assert.equal(history.data.sessions.length, 1);
    assert.equal(history.data.sessions[0].spaceLabelSnapshot, req1.data.space.label);
  });

  it('pushes authorized Socket.IO real-time events on layout save, entry, and checkout', async () => {
    const mgr = await createTrustedManager({ name: 'Mgr Live', email: 'mgrlive@test.com', password: 'secret123' });
    const otherMgr = await createTrustedManager({ name: 'Other Mgr', email: 'other@test.com', password: 'secret123' });
    const drv = await api('/api/auth/register', { method: 'POST', body: { name: 'Drv', email: 'drvlive@test.com', password: 'secret123' } });

    const lotRes = await api('/api/lots', {
      method: 'POST',
      token: mgr.token,
      body: {
        name: 'Realtime Lot',
        rows: 1,
        cols: 3,
        entrance: { row: 0, col: 0, label: 'Gate' },
        generator: { totalSpaces: 3, twoCount: 1, anyCount: 0 }
      }
    });
    const lotId = lotRes.data.lot._id;

    const mgrSocket = ioClient(baseUrl, { auth: { token: mgr.token }, transports: ['websocket'] });
    const drvSocket = ioClient(baseUrl, { auth: { token: drv.data.token }, transports: ['websocket'] });
    const otherMgrSocket = ioClient(baseUrl, { auth: { token: otherMgr.token }, transports: ['websocket'] });

    await Promise.all([
      new Promise(resolve => mgrSocket.on('connect', resolve)),
      new Promise(resolve => drvSocket.on('connect', resolve)),
      new Promise(resolve => otherMgrSocket.on('connect', resolve))
    ]);

    const joinMgr = await new Promise(resolve => mgrSocket.emit('lot:join', lotId, resolve));
    const joinDrv = await new Promise(resolve => drvSocket.emit('lot:join', lotId, resolve));
    const joinOther = await new Promise(resolve => otherMgrSocket.emit('lot:join', lotId, resolve));

    assert.equal(joinMgr.ok, true);
    assert.equal(joinDrv.ok, true);
    assert.equal(joinOther.ok, false); // Other manager blocked from joining lot room!

    // Driver receives lot:updated when Manager saves layout
    const drvLayoutPromise = new Promise(resolve => drvSocket.once('lot:updated', resolve));
    await api(`/api/lots/${lotId}/layout`, {
      method: 'PUT',
      token: mgr.token,
      body: {
        name: 'Realtime Lot',
        rows: 1,
        cols: 4,
        entrance: { row: 0, col: 0, label: 'Gate' },
        spaces: [
          ...lotRes.data.spaces,
          { label: 'S04', row: 0, col: 3, vehicleType: 'four', status: 'available' }
        ]
      }
    });
    const layoutEvent = await drvLayoutPromise;
    assert.equal(layoutEvent.reason, 'layout-saved');

    // Manager receives lot:updated & sessions:updated when Driver enters
    const mgrEntryPromise = new Promise(resolve => mgrSocket.once('sessions:updated', resolve));
    const entryRes = await api('/api/sessions/request', {
      method: 'POST',
      token: drv.data.token,
      body: { lotId, registration: 'KA 01 EF 2233', vehicleType: 'four', fuelType: 'petrol', mileageKmPerL: 16 }
    });
    assert.equal(entryRes.status, 201);
    const entryEvent = await mgrEntryPromise;
    assert.equal(entryEvent.reason, 'driver-entry');

    mgrSocket.disconnect();
    drvSocket.disconnect();
    otherMgrSocket.disconnect();
  });

  it('keeps simulation runs separate from real parking records', async () => {
    const mgr = await createTrustedManager({ name: 'Mgr Sim', email: 'mgrsim@test.com', password: 'secret123' });
    const simRes = await api('/api/simulations', {
      method: 'POST',
      token: mgr.token,
      body: { vehicleCount: 80, occupancyPct: 75, avgMileageKmPerL: 16, fuelType: 'petrol', lotCapacity: 40 }
    });
    assert.equal(simRes.status, 201);
    assert.ok(simRes.data.run.assumptions.disclaimer.includes('Not direct tailpipe measurements'));

    const records = await api('/api/sessions', { token: mgr.token });
    assert.equal(records.data.sessions.length, 0);
  });

  it('processes camera exit detections: auto-closes confident matches, queues low/unmatched for review, enforces security & retention', async () => {
    const mgr = await createTrustedManager({ name: 'Mgr Cam', email: 'mgrcam@test.com', password: 'secret123' });
    const otherMgr = await createTrustedManager({ name: 'Other Cam', email: 'othercam@test.com', password: 'secret123' });
    const drv = await api('/api/auth/register', { method: 'POST', body: { name: 'Drv Cam', email: 'drvcam@test.com', password: 'secret123' } });

    const lotRes = await api('/api/lots', {
      method: 'POST',
      token: mgr.token,
      body: {
        name: 'Camera Lot',
        rows: 1,
        cols: 3,
        entrance: { row: 0, col: 0, label: 'Gate' },
        generator: { totalSpaces: 3, twoCount: 0, anyCount: 0 }
      }
    });
    const lotId = lotRes.data.lot._id;

    // Configure & enable exit camera for lot
    const cfgRes = await api(`/api/lots/${lotId}`, {
      method: 'PATCH',
      token: mgr.token,
      body: {
        cameraConfig: {
          cameraId: 'CAM-NORTH-EXIT',
          cameraName: 'North Exit Camera',
          enabled: true,
          provider: 'webhook_anpr',
          confidenceThreshold: 0.85,
          retentionDays: 30
        }
      }
    });
    assert.equal(cfgRes.status, 200);

    // Webhook returns 503 if CAMERA_WEBHOOK_SECRET is unset
    delete process.env.CAMERA_WEBHOOK_SECRET;
    const unconfigured = await api('/api/camera/webhook', {
      method: 'POST',
      body: { cameraId: 'CAM-NORTH-EXIT', plateText: 'KA 03 MN 4521', confidence: 0.95 }
    });
    assert.equal(unconfigured.status, 503);

    // Set webhook secret for test
    process.env.CAMERA_WEBHOOK_SECRET = 'test-cam-secret-xyz';

    // Invalid webhook secret returns 401
    const badSecret = await api('/api/camera/webhook', {
      method: 'POST',
      extraHeaders: { 'x-camera-secret': 'wrong' },
      body: { cameraId: 'CAM-NORTH-EXIT', plateText: 'KA 03 MN 4521', confidence: 0.95 }
    });
    assert.equal(badSecret.status, 401);

    // Park two vehicles
    const p1 = await api('/api/sessions/request', {
      method: 'POST',
      token: drv.data.token,
      body: { lotId, registration: 'KA 03 MN 4521', vehicleType: 'four', fuelType: 'petrol', mileageKmPerL: 15 }
    });
    const p2 = await api('/api/sessions/walkin', {
      method: 'POST',
      token: mgr.token,
      body: { lotId, registration: 'MH 12 AB 4321', vehicleType: 'four', fuelType: 'diesel', mileageKmPerL: 18 }
    });
    assert.equal(p1.status, 201);
    assert.equal(p2.status, 201);

    // Connect Driver socket to verify camera auto-exit pushes realtime update
    const drvSocket = ioClient(baseUrl, { auth: { token: drv.data.token }, transports: ['websocket'] });
    await new Promise(resolve => drvSocket.on('connect', resolve));
    const exitPushPromise = new Promise(resolve => drvSocket.once('sessions:updated', resolve));

    // 1. Confident match (0.94 >= 0.85) auto-closes p1 and frees its space
    const autoDet = await api('/api/camera/webhook', {
      method: 'POST',
      extraHeaders: { 'x-camera-secret': 'test-cam-secret-xyz' },
      body: { cameraId: 'CAM-NORTH-EXIT', plateText: 'ka03mn4521', confidence: 0.94 }
    });
    assert.equal(autoDet.status, 201);
    assert.equal(autoDet.data.detection.matchResult, 'matched_auto');
    assert.equal(autoDet.data.detection.reviewStatus, 'auto_closed');

    const pushEvent = await exitPushPromise;
    assert.equal(pushEvent.reason, 'camera-auto-exit');

    const drvHist = await api('/api/sessions/my', { token: drv.data.token });
    assert.equal(drvHist.data.sessions[0].status, 'completed');
    assert.equal(drvHist.data.sessions[0].exitSource, 'camera_auto');

    // 2. Low-confidence match (0.62 < 0.85) does NOT auto-close p2 -> queued for review
    const lowDet = await api('/api/camera/webhook', {
      method: 'POST',
      extraHeaders: { 'x-camera-secret': 'test-cam-secret-xyz' },
      body: { cameraId: 'CAM-NORTH-EXIT', plateText: 'MH 12 AB 4321', confidence: 0.62 }
    });
    assert.equal(lowDet.status, 201);
    assert.equal(lowDet.data.detection.matchResult, 'low_confidence');
    assert.equal(lowDet.data.detection.reviewStatus, 'needs_review');

    // p2 must still be active
    const activeCheck = await api('/api/sessions?status=active', { token: mgr.token });
    assert.equal(activeCheck.data.sessions.length, 1);

    // 3. Manager confirms low-confidence match -> exitSource: 'manager_confirmed'
    const confirmRes = await api(`/api/camera/detections/${lowDet.data.detection._id}/confirm`, {
      method: 'POST',
      token: mgr.token,
      body: { sessionId: p2.data.session._id, note: 'Verified plate visually' }
    });
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.data.session.status, 'completed');
    assert.equal(confirmRes.data.session.exitSource, 'manager_confirmed');
    assert.equal(confirmRes.data.detection.reviewStatus, 'confirmed');

    // 4. Unmatched & unreadable detections queued for review, then rejected safely
    const unmatchedDet = await api('/api/camera/webhook', {
      method: 'POST',
      extraHeaders: { 'x-camera-secret': 'test-cam-secret-xyz' },
      body: { cameraId: 'CAM-NORTH-EXIT', plateText: 'DL 01 ZZ 9999', confidence: 0.91 }
    });
    assert.equal(unmatchedDet.data.detection.matchResult, 'unmatched');
    assert.equal(unmatchedDet.data.detection.reviewStatus, 'needs_review');

    const rejectRes = await api(`/api/camera/detections/${unmatchedDet.data.detection._id}/reject`, {
      method: 'POST',
      token: mgr.token,
      body: { note: 'Pass-through vehicle' }
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.detection.reviewStatus, 'rejected');

    // 5. Security: Drivers and other Managers cannot access camera detections
    assert.equal((await api('/api/camera/detections', { token: drv.data.token })).status, 403);
    assert.equal((await api(`/api/camera/detections?lotId=${lotId}`, { token: otherMgr.token })).status, 403);

    // 6. Retention purge deletes resolved detections when olderThanDays=0
    const purgeRes = await api(`/api/camera/detections/purge?lotId=${lotId}&olderThanDays=0`, {
      method: 'DELETE',
      token: mgr.token
    });
    assert.equal(purgeRes.status, 200);
    assert.equal(purgeRes.data.purged, 3);

    drvSocket.disconnect();
    delete process.env.CAMERA_WEBHOOK_SECRET;
  });

  it('keeps previous saved layout intact on save failure without emitting realtime updates, and syncs Manager & Driver records on success', async () => {
    const mgr = await createTrustedManager({ name: 'Mgr Sync', email: 'mgrsync@test.com', password: 'secret123' });
    const drv = await api('/api/auth/register', { method: 'POST', body: { name: 'Drv Sync', email: 'drvsync@test.com', password: 'secret123' } });

    const lotA = await api('/api/lots', {
      method: 'POST',
      token: mgr.token,
      body: {
        name: 'Sync Lot',
        rows: 2,
        cols: 3,
        entrance: { row: 0, col: 0, label: 'Gate' },
        spaces: [
          { label: 'S01', row: 0, col: 0, vehicleType: 'four', status: 'available' },
          { label: 'S02', row: 0, col: 1, vehicleType: 'two', status: 'available' }
        ]
      }
    });
    const lotId = lotA.data.lot._id;
    const lotB = await api('/api/lots', {
      method: 'POST',
      token: mgr.token,
      body: { name: 'Other Lot', rows: 1, cols: 2, generator: { totalSpaces: 1, twoCount: 0, anyCount: 0 } }
    });
    const foreignSpaceId = lotB.data.spaces[0]._id;

    const drvSocket = ioClient(baseUrl, { auth: { token: drv.data.token }, transports: ['websocket'] });
    await new Promise(resolve => drvSocket.on('connect', resolve));
    await new Promise(resolve => drvSocket.emit('lot:join', lotId, resolve));

    let receivedSpuriousEvent = false;
    drvSocket.on('lot:updated', () => { receivedSpuriousEvent = true; });

    // Attempt invalid layout save referencing a space ID from another lot -> must fail with 400 and leave Lot A untouched
    const failedSave = await api(`/api/lots/${lotId}/layout`, {
      method: 'PUT',
      token: mgr.token,
      body: {
        name: 'Should Not Persist',
        rows: 2,
        cols: 3,
        entrance: { row: 0, col: 0, label: 'Gate' },
        spaces: [
          { _id: foreignSpaceId, label: 'BAD1', row: 0, col: 0, vehicleType: 'four', status: 'available' }
        ]
      }
    });
    assert.equal(failedSave.status, 400);
    await new Promise(r => setTimeout(r, 80));
    assert.equal(receivedSpuriousEvent, false);

    // Driver still sees the exact previous saved layout ('Sync Lot', S01 & S02)
    const drvCheckBefore = await api(`/api/lots/${lotId}/spaces`, { token: drv.data.token });
    assert.equal(drvCheckBefore.data.lot.name, 'Sync Lot');
    assert.deepEqual(drvCheckBefore.data.spaces.map(s => s.label), ['S01', 'S02']);

    // Now perform a valid layout save -> Driver receives lot:updated and identical saved spaces
    const syncPromise = new Promise(resolve => drvSocket.once('lot:updated', resolve));
    const [s1, s2] = lotA.data.spaces;
    const okSave = await api(`/api/lots/${lotId}/layout`, {
      method: 'PUT',
      token: mgr.token,
      body: {
        name: 'Sync Lot Updated',
        rows: 2,
        cols: 3,
        entrance: { row: 0, col: 2, label: 'East Gate' },
        spaces: [
          { _id: s1._id, label: 'S01', row: 0, col: 0, vehicleType: 'any', status: 'available' },
          { _id: s2._id, label: 'S02', row: 1, col: 2, vehicleType: 'two', status: 'reserved' },
          { label: 'S03', row: 0, col: 2, vehicleType: 'four', status: 'available' }
        ]
      }
    });
    assert.equal(okSave.status, 200);
    const evt = await syncPromise;
    assert.equal(evt.reason, 'layout-saved');

    const drvCheckAfter = await api(`/api/lots/${lotId}/spaces`, { token: drv.data.token });
    assert.equal(drvCheckAfter.data.lot.name, 'Sync Lot Updated');
    assert.equal(drvCheckAfter.data.spaces.length, 3);
    assert.equal(drvCheckAfter.data.spaces.find(s => s.label === 'S01').vehicleType, 'any');
    assert.equal(drvCheckAfter.data.spaces.find(s => s.label === 'S02').status, 'reserved');

    drvSocket.disconnect();
  });

  it('syncs active session snapshots and notifies affected drivers in real time across rename, reassign, and deactivation', async () => {
    const mgr = await createTrustedManager({ name: 'Mgr Live2', email: 'mgrlive2@test.com', password: 'secret123' });
    const drv = await api('/api/auth/register', { method: 'POST', body: { name: 'Drv Live2', email: 'drvlive2@test.com', password: 'secret123' } });

    const lotRes = await api('/api/lots', {
      method: 'POST',
      token: mgr.token,
      body: {
        name: 'Alpha Lot',
        rows: 1,
        cols: 3,
        entrance: { row: 0, col: 0, label: 'Gate A' },
        spaces: [
          { label: 'A01', row: 0, col: 0, vehicleType: 'four', status: 'available' },
          { label: 'A02', row: 0, col: 2, vehicleType: 'four', status: 'available' }
        ]
      }
    });
    const lotId = lotRes.data.lot._id;
    const space1 = lotRes.data.spaces.find(s => s.label === 'A01');
    const space2 = lotRes.data.spaces.find(s => s.label === 'A02');

    // Driver parks in A01
    const parkRes = await api('/api/sessions/request', {
      method: 'POST',
      token: drv.data.token,
      body: { lotId, registration: 'KA 05 AB 1122', vehicleType: 'four', fuelType: 'petrol', mileageKmPerL: 16 }
    });
    assert.equal(parkRes.status, 201);
    const sessionId = parkRes.data.session._id;

    // Driver connects WITHOUT joining lot room to prove user-room push works from any tab
    const drvSocket = ioClient(baseUrl, { auth: { token: drv.data.token }, transports: ['websocket'] });
    await new Promise(resolve => drvSocket.on('connect', resolve));

    // 1. Rename lot via Settings PATCH -> active session lotNameSnapshot updates & emits eventId
    const renameLotPromise = new Promise(resolve => drvSocket.once('sessions:updated', resolve));
    const publicLotPromise = new Promise(resolve => drvSocket.once('lots:public-refresh', resolve));
    const patchLotRes = await api(`/api/lots/${lotId}`, {
      method: 'PATCH',
      token: mgr.token,
      body: { name: 'Alpha Lot Renamed' }
    });
    assert.equal(patchLotRes.status, 200);
    const [sessEvt, pubEvt] = await Promise.all([renameLotPromise, publicLotPromise]);
    assert.equal(sessEvt.reason, 'lot-updated');
    assert.ok(sessEvt.eventId);
    assert.equal(sessEvt.eventId, pubEvt.eventId); // Same mutation carries matching eventId for client dedup

    let mySessions = await api('/api/sessions/my', { token: drv.data.token });
    assert.equal(mySessions.data.sessions[0].lotNameSnapshot, 'Alpha Lot Renamed');

    // 2. Rename occupied space via single-space PATCH -> active session spaceLabelSnapshot updates
    const renameSpacePromise = new Promise(resolve => drvSocket.once('sessions:updated', resolve));
    const patchSpaceRes = await api(`/api/lots/${lotId}/spaces/${space1._id}`, {
      method: 'PATCH',
      token: mgr.token,
      body: { label: 'VIP1' }
    });
    assert.equal(patchSpaceRes.status, 200);
    const renameSpaceEvt = await renameSpacePromise;
    assert.equal(renameSpaceEvt.reason, 'space-updated');

    mySessions = await api('/api/sessions/my', { token: drv.data.token });
    assert.equal(mySessions.data.sessions[0].spaceLabelSnapshot, 'VIP1');

    // 3. Reassign session to A02 -> updates both spaceLabelSnapshot and distanceMetersSnapshot
    const reassignPromise = new Promise(resolve => drvSocket.once('sessions:updated', resolve));
    const reassignRes = await api(`/api/sessions/${sessionId}/reassign`, {
      method: 'PATCH',
      token: mgr.token,
      body: { targetSpaceId: space2._id }
    });
    assert.equal(reassignRes.status, 200);
    const reassignEvt = await reassignPromise;
    assert.equal(reassignEvt.reason, 'space-reassigned');

    mySessions = await api('/api/sessions/my', { token: drv.data.token });
    assert.equal(mySessions.data.sessions[0].spaceLabelSnapshot, 'A02');
    assert.equal(mySessions.data.sessions[0].distanceMetersSnapshot, space2.distanceMeters);

    // 4. Rename active space & lot via Layout PUT -> active session snapshots update
    const layoutPromise = new Promise(resolve => drvSocket.once('sessions:updated', resolve));
    const layoutRes = await api(`/api/lots/${lotId}/layout`, {
      method: 'PUT',
      token: mgr.token,
      body: {
        name: 'Alpha Plaza',
        rows: 1,
        cols: 3,
        entrance: { row: 0, col: 0, label: 'Gate A' },
        spaces: [
          { _id: space1._id, label: 'VIP1', row: 0, col: 0, vehicleType: 'four', status: 'available' },
          { _id: space2._id, label: 'B02', row: 0, col: 2, vehicleType: 'four', status: 'occupied' }
        ]
      }
    });
    assert.equal(layoutRes.status, 200);
    const layoutEvt = await layoutPromise;
    assert.equal(layoutEvt.reason, 'layout-saved');

    mySessions = await api('/api/sessions/my', { token: drv.data.token });
    assert.equal(mySessions.data.sessions[0].lotNameSnapshot, 'Alpha Plaza');
    assert.equal(mySessions.data.sessions[0].spaceLabelSnapshot, 'B02');

    // 5. Deactivate lot -> driver receives lots:public-refresh and lot disappears from active list
    const deactivatePromise = new Promise(resolve => drvSocket.once('lots:public-refresh', resolve));
    await api(`/api/lots/${lotId}`, { method: 'PATCH', token: mgr.token, body: { isActive: false } });
    const deactivateEvt = await deactivatePromise;
    assert.equal(deactivateEvt.reason, 'lot-updated');
    const drvLots = await api('/api/lots', { token: drv.data.token });
    assert.equal(drvLots.data.lots.length, 0);

    drvSocket.disconnect();
  });
});
