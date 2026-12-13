import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';
import { _electron, chromium } from 'playwright';

const electronMode = process.argv.includes('--electron');
const port = electronMode ? 4206 : 4205;
const backendPort = '4307';
if (electronMode) process.env.VITE_API_URL = `http://127.0.0.1:${backendPort}`;
const origin = `http://localhost:${port}`;
const server = await createServer({ server: { host: 'localhost', port, strictPort: true }, logLevel: 'error' });
await server.listen();
await mkdir('.test-temp', { recursive: true });

async function openPhoneSettings(page) {
  await page.waitForFunction(() => window.__sakhiGo);
  await page.evaluate(() => window.__sakhiGo('home'));
  await page.getByRole('button', { name: 'Connect a phone' }).click();
  await page.getByRole('heading', { name: 'Phone', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Show QR and URL' }).click();
}

let runtime;
try {
  if (electronMode) {
    const profile = path.resolve('.test-temp/widget-pairing-runtime');
    await mkdir(profile, { recursive: true });
    const database = path.join(profile, 'pairing.db');
    const { DatabaseSync } = await import('node:sqlite');
    const fixture = new DatabaseSync(database);
    fixture.exec(`
      CREATE TABLE IF NOT EXISTS Workspace (id TEXT PRIMARY KEY, name TEXT NOT NULL, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME NOT NULL);
      CREATE TABLE IF NOT EXISTS Device (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES Workspace(id), name TEXT NOT NULL,
        kind TEXT NOT NULL, platform TEXT NOT NULL, tokenHash TEXT UNIQUE, tokenVersion INTEGER NOT NULL DEFAULT 1,
        permissions TEXT, lastSeenAt DATETIME, revokedAt DATETIME, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE IF NOT EXISTS PairingSession (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL, code TEXT NOT NULL UNIQUE, state TEXT NOT NULL DEFAULT 'pending',
        claimName TEXT, claimKind TEXT, claimPlatform TEXT, hostConfirmed BOOLEAN NOT NULL DEFAULT 0, clientConfirmed BOOLEAN NOT NULL DEFAULT 0,
        issuedToken TEXT, deviceId TEXT, expiresAt DATETIME NOT NULL, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP);
      INSERT OR IGNORE INTO Workspace (id, name, updatedAt) VALUES ('default', 'Test workspace', CURRENT_TIMESTAMP);
    `);
    fixture.close();
    const env = {
      ...process.env, VITE_PORT: String(port), PORT: backendPort,
      APPDATA: profile, LOCALAPPDATA: profile, SAKHI_DATA_DIR: path.join(profile, 'backend-data'),
      SAKHI_SECURITY_DIR: path.join(profile, 'security'), SAKHI_CONNECT_PORT: '0',
      DATABASE_URL: `file:${database.replaceAll('\\', '/')}`,
    };
    delete env.ELECTRON_RUN_AS_NODE;
    runtime = await _electron.launch({
      args: ['.', '--dev', `--user-data-dir=${profile}`],
      env,
      timeout: 30000,
    });
    const page = await runtime.firstWindow();
    await page.waitForURL(`${origin}/widget.html`);
    const health = `http://127.0.0.1:${backendPort}/api/health`;
    const deadline = Date.now() + 15000;
    for (;;) {
      const response = await fetch(health).catch(() => null);
      if (response?.ok) break;
      if (Date.now() >= deadline) throw new Error('Sakhi test backend did not start.');
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    const [response] = await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/connect/pair/session') && response.request().method() === 'POST'),
      openPhoneSettings(page),
    ]);
    const result = await response.json();
    assert.equal(response.ok(), true, `Pairing backend returned HTTP ${response.status()}: ${result.error ?? ''}`);
    assert.match(result.session.code, /^\d{6}$/);
    await page.getByRole('img', { name: 'Sakhi phone pairing QR code' }).waitFor();
    await page.getByRole('button', { name: 'Cancel invitation' }).click();
    await page.getByText('Invitation cancelled.').waitFor();
    console.log('PASS: the actual Electron Island creates a backend invitation, displays its QR, and cancels it');
  } else {
    runtime = await chromium.launch();
    const page = await runtime.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.route('**/api/connect/pair/**', route => {
      const request = route.request();
      const endpoint = new URL(request.url()).pathname.split('/').at(-1);
      const session = {
        id: 'qa', state: 'pending', code: '481592', secondsRemaining: 55,
        addresses: ['192.168.1.100'], url: 'sakhi://pair?h=192.168.1.100&p=3107&c=481592&k=fixture',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' },
      });
      if (endpoint === 'qa') Object.assign(session, { state: 'claimed', claim: { name: 'QA phone' } });
      if (endpoint === 'confirm') {
        assert.deepEqual(request.postDataJSON().grants, { remote: true, files: false });
        Object.assign(session, { state: 'completed', claim: { name: 'QA phone' } });
      }
      return route.fulfill({ json: { session }, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto(`${origin}/widget.html`);
    await page.locator('.shell').waitFor();
    await page.evaluate(() => { delete window.sakhiPairingPreview; });
    await openPhoneSettings(page);
    await page.getByRole('img', { name: 'Sakhi phone pairing QR code' }).waitFor();
    await page.getByLabel('Connection code').filter({ hasText: '9W-481592' }).waitFor();
    await page.screenshot({ path: '.test-temp/sakhi-phone-pairing-1920x1080.png' });
    await page.getByText('QA phone is requesting access.').waitFor();
    const screen = page.getByRole('button', { name: 'Allow screen control' });
    const files = page.getByRole('button', { name: 'Allow file access' });
    assert.equal(await screen.getAttribute('aria-pressed'), 'false');
    assert.equal(await files.getAttribute('aria-pressed'), 'false');
    await screen.click();
    await page.getByRole('button', { name: 'Allow pairing' }).click();
    await page.getByText('QA phone connected.').waitFor();
    console.log('PASS: the Island Home shortcut opens Phone Settings, displays a QR and code, and asks for explicit scope consent');
  }
} finally {
  await runtime?.close();
  await server.close();
}
