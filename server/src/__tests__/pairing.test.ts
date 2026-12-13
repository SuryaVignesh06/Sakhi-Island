import './trust-env.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { before, after, test } from 'node:test';
import express from 'express';

assert.match(process.env.DATABASE_URL ?? '', /sakhi-tests-.*\/test\.db$/, 'Run with the isolated connectivity harness');
const fixtures = path.resolve('..', '.test-temp');
mkdirSync(fixtures, { recursive: true });
const dbDir = mkdtempSync(path.join(fixtures, 'pairing-'));
const dbFile = path.join(dbDir, 'fixture.db');
process.env.DATABASE_URL = `file:${dbFile.replaceAll('\\', '/')}`;
const desktopToken = randomBytes(32).toString('hex');
process.env.SAKHI_DESKTOP_TOKEN = desktopToken;
process.env.SAKHI_CONNECT_PORT = '0';
process.env.SAKHI_PAIR_ATTEMPTS_PER_MINUTE = '8';

const { connect } = await import('../routes/connect.js');
const { ensureLan } = await import('../connect/channel/service.js');
const { desktopIdentity } = await import('../connect/channel/lan.js');
const { db } = await import('../db/client.js');
const { Channel } = await import(new URL('../../../src/connect/secure/channel.ts', import.meta.url).href);
let api: Server;
let base: string;
let lan: Awaited<ReturnType<typeof ensureLan>>;
let pin: { origin: string; key: string };

before(async () => {
  // The fixture has the four tables used by pairing and revocation.
  await db.raw.$executeRaw`
    CREATE TABLE Workspace (id TEXT PRIMARY KEY, name TEXT NOT NULL, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME NOT NULL)`;
  await db.raw.$executeRaw`
    CREATE TABLE Device (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES Workspace(id), name TEXT NOT NULL,
      kind TEXT NOT NULL, platform TEXT NOT NULL, tokenHash TEXT UNIQUE, tokenVersion INTEGER NOT NULL DEFAULT 1,
      permissions TEXT, lastSeenAt DATETIME, revokedAt DATETIME, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP)`;
  await db.raw.$executeRaw`
    CREATE TABLE PairingSession (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL, code TEXT NOT NULL UNIQUE, state TEXT NOT NULL DEFAULT 'pending',
      claimName TEXT, claimKind TEXT, claimPlatform TEXT, hostConfirmed BOOLEAN NOT NULL DEFAULT 0, clientConfirmed BOOLEAN NOT NULL DEFAULT 0,
      issuedToken TEXT, deviceId TEXT, expiresAt DATETIME NOT NULL, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP)`;
  await db.raw.$executeRaw`
    CREATE TABLE AuditLog (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES Workspace(id), deviceId TEXT, deviceName TEXT,
      kind TEXT NOT NULL, summary TEXT NOT NULL, detail TEXT, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP)`;
  const app = express();
  app.use(express.json());
  app.use('/api/connect', connect);
  api = await new Promise<Server>(resolve => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
  const { port } = api.address() as AddressInfo;
  base = `http://127.0.0.1:${port}/api/connect`;
  process.env.PORT = String(port);
  lan = await ensureLan();
  pin = { origin: `http://127.0.0.1:${lan.port}`, key: (await desktopIdentity()).key };
});

after(async () => {
  await lan?.close();
  api?.closeAllConnections();
  if (api) await new Promise<void>(resolve => api.close(() => resolve()));
  await db.raw.$disconnect();
  for (const suffix of ['', '-journal', '-shm', '-wal']) rmSync(dbFile + suffix, { force: true });
  rmdirSync(dbDir);
});

function request(method: string, body?: unknown, desktop = false): RequestInit {
  return { method, headers: { 'content-type': 'application/json', ...(desktop ? { 'x-sakhi-session': desktopToken } : {}) }, body: JSON.stringify(body) };
}

const host = (path: string, method = 'GET', body?: unknown) => fetch(base + path, request(method, body, true));
const phone = () => {
  const channel = new Channel(pin);
  return (path: string, method = 'GET', body?: unknown, headers?: Record<string, string>) => {
    const init = request(method, body);
    return channel.fetch('/api/connect' + path, { ...init, headers: { ...init.headers, ...headers } });
  };
};

async function invitation() {
  const response = await host('/pair/session', 'POST');
  assert.equal(response.status, 200);
  return (await response.json()).session as { id: string; code: string; secondsRemaining: number };
}

const identity = { name: 'Test phone', platform: 'Android', kind: 'mobile' };
const newProof = () => randomBytes(32).toString('hex');

test('LAN pairing binds the claimant, persists no plaintext credential, and reconnects until revoked', async () => {
  const ownerPhone = phone();
  const stranger = phone();
  const { id: sessionId, code, secondsRemaining } = await invitation();
  const proof = newProof();
  const attackerProof = newProof();
  assert.equal(secondsRemaining, 120);

  assert.equal((await stranger(`/pair/session/${sessionId}`)).status, 403);
  assert.equal((await stranger(`/PAIR/session/${sessionId}/`)).status, 403);
  assert.equal((await stranger(`/pair/session/${sessionId}`, 'DELETE')).status, 403);
  const claimed = await ownerPhone('/pair/claim', 'POST', { code, ...identity, proof });
  assert.equal(claimed.status, 200);
  assert.equal(claimed.headers.get('cache-control'), 'no-store');
  assert.equal((await stranger('/pair/claim', 'POST', { code, ...identity, proof: attackerProof })).status, 400);
  assert.equal((await stranger('/pair/status', 'POST', { sessionId, proof: attackerProof })).status, 404);
  assert.equal((await stranger('/pair/confirm', 'POST', { sessionId, side: 'client', proof: attackerProof })).status, 400);
  assert.equal((await stranger('/pair/confirm', 'POST', { sessionId, side: 'host' })).status, 403);
  assert.equal((await ownerPhone('/pair/collect', 'POST', { sessionId, proof })).status, 409);
  const confirmations = await Promise.all([
    host('/pair/confirm', 'POST', { sessionId, side: 'host', grants: { remote: true } }),
    ownerPhone('/pair/confirm', 'POST', { sessionId, side: 'client', proof, grants: { files: true } }),
  ]);
  assert.ok(confirmations.every(response => response.ok));
  assert.equal((await stranger('/pair/collect', 'POST', { sessionId, proof: attackerProof })).status, 409);
  const collection = await Promise.all([ownerPhone, ownerPhone].map(client => client('/pair/collect', 'POST', { sessionId, proof })));
  assert.deepEqual(collection.map(response => response.status).sort(), [200, 409]);
  const { token, device } = await collection.find(response => response.ok)!.json();
  const row = await db.raw.pairingSession.findUniqueOrThrow({ where: { id: sessionId } });
  assert.equal(row.issuedToken, null);
  const stored = await db.raw.device.findUniqueOrThrow({ where: { id: device.id } });
  assert.ok(stored.tokenHash && stored.tokenHash !== token, 'only a digest may be stored');
  assert.ok(stored.permissions);
  const grants = JSON.parse(stored.permissions);
  assert.equal(grants.remote, true);
  assert.equal(grants.files, false);

  const reconnect = phone();
  const auth = { authorization: `Bearer ${token}` };
  assert.equal((await reconnect('/devices/me', 'GET', undefined, auth)).status, 200);
  assert.equal((await host(`/devices/${device.id}`, 'DELETE')).status, 200);
  assert.equal((await phone()('/devices/me', 'GET', undefined, auth)).status, 401);
});

test('cancelled and expired invitations fail closed', async () => {
  const paired = phone();
  const cancelled = await invitation();
  const proof = newProof();
  assert.equal((await paired('/pair/claim', 'POST', { code: cancelled.code, ...identity, proof })).status, 200);
  assert.equal((await host(`/pair/session/${cancelled.id}`, 'DELETE')).status, 200);
  assert.equal((await paired('/pair/confirm', 'POST', { sessionId: cancelled.id, side: 'client', proof })).status, 400);
  assert.equal((await paired('/pair/collect', 'POST', { sessionId: cancelled.id, proof })).status, 409);
  const expired = await invitation();
  await db.raw.pairingSession.update({ where: { id: expired.id }, data: { expiresAt: new Date(Date.now() - 1) } });
  assert.equal((await paired('/pair/claim', 'POST', { code: expired.code, ...identity, proof: newProof() })).status, 400);
});

test('LAN claim attempts are rate limited across encrypted sessions', async () => {
  for (let i = 0; i < 4; i++) {
    const response = await phone()('/pair/claim', 'POST', {});
    assert.equal(response.status, 400);
  }
  const limited = await phone()('/pair/claim', 'POST', {});
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
});
