import crypto from 'node:crypto';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import type { RequestHandler } from 'express';
import { atomicWrite } from './atomic.js';

const port = Number(process.env.PORT ?? 3007);
const sessionName = port === 3007 ? 'desktop-session' : `desktop-session-${port}`;
export const sessionFile = path.join(process.env.SAKHI_DATA_DIR ?? path.join(process.cwd(), '.data'), sessionName);
function existingSession(): string {
  try {
    const value = readFileSync(sessionFile, 'utf8').trim();
    return /^[A-Za-z0-9_-]{32,128}$/.test(value) ? value : '';
  } catch { return ''; }
}
const token = process.env.SAKHI_DESKTOP_TOKEN || existingSession() || crypto.randomBytes(32).toString('base64url');
export function publishDesktopSession() { atomicWrite(sessionFile, token); }
type RequestLike = Pick<IncomingMessage, 'headers' | 'socket'>;
export function loopback(req: RequestLike): boolean {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
}
export function trustedOrigin(origin: string | undefined): boolean {
  if (!origin || origin === 'null' || origin === 'file://') return true; // Still requires desktop session credential.
  if (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i.test(origin)) return true;
  return false;
}
export function desktopAuthenticated(req: RequestLike): boolean {
  /* A request the LAN listener forwarded arrives on loopback, but it is a
     phone's. It is never the desktop, whatever else it carries. */
  if (req.headers['x-sakhi-tunnel'] !== undefined) return false;
  if (!loopback(req) || !trustedOrigin(req.headers.origin)) return false;
  const header = req.headers['x-sakhi-session'];
  const cookie = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith('sakhi_session='))?.slice(14);
  const candidate = typeof header === 'string' ? header : cookie;
  if (!candidate) return false;
  const a = Buffer.from(candidate), b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const requireDesktop: RequestHandler = (req, res, next) => {
  if (desktopAuthenticated(req)) return next();
  res.status(401).json({ error: 'An authenticated desktop session is required.', code: 'UNAUTHENTICATED' });
};

/** Explicit browser-dev login; the token is read by the user from the local session file. */
export const desktopLogin: RequestHandler = (req, res) => {
  if (!loopback(req) || !trustedOrigin(req.headers.origin)) { res.sendStatus(403); return; }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; form-action 'self'; frame-ancestors 'none'");
  if (req.method === 'GET') {
    res.type('html').send(`<!doctype html><title>Sakhi desktop sign in</title><h1>Sakhi desktop sign in</h1><p>Enter the value from ${sessionName} in Sakhi's backend data folder. Keep this local session credential private.</p><form method="post"><input name="token" type="password" required autocomplete="off"><button>Sign in</button></form>`);
    return;
  }
  const candidate = req.body?.token;
  const a = Buffer.from(typeof candidate === 'string' ? candidate : ''), b = Buffer.from(token);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { res.sendStatus(401); return; }
  res.setHeader('Set-Cookie', `sakhi_session=${token}; HttpOnly; SameSite=Strict; Path=/`);
  res.send('Signed in. Return to the Sakhi tab and reload.');
};
