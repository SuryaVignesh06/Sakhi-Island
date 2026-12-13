import crypto from 'node:crypto';
import { db } from '../db/client.js';
import { WORKSPACE_ID, lanAddresses, networkFacts } from '../workspace/identity.js';
import { createDevice } from './registry.js';
import { DEFAULT_GRANTS, type ScopeGrants } from './permissions.js';
import { audit } from '../workspace/audit.js';

/**
 * Sakhi Connect — pairing a phone to this desktop.
 *
 * The shape of the flow, and why:
 *
 *   1. Desktop opens a session. It gets an id and six digits, valid two minutes.
 *   2. Phone claims the code (by scanning the QR, which is just a URL
 *      carrying the code, or by typing it). Claiming proves possession of
 *      the code but grants nothing.
 *   3. BOTH sides confirm, each naming the other device.
 *   4. Only the claimant can collect the token after both confirmations.
 *
 * The QR carries no credential. Someone who photographs the screen over the
 * user's shoulder gets a code that is useless without the user pressing
 * Connect on the desktop, and useless entirely after two minutes.
 */

const TTL_MS = 120_000;
const claims = new Map<string, { digest: Buffer; expiresAt: number; grants?: Partial<ScopeGrants> }>();
const operations = new Map<string, Promise<unknown>>();

async function serial<T>(id: string, run: () => Promise<T>): Promise<T> {
  const pending = (operations.get(id) ?? Promise.resolve()).catch(() => {}).then(run);
  operations.set(id, pending);
  try { return await pending; }
  finally { if (operations.get(id) === pending) operations.delete(id); }
}

function proofDigest(proof: unknown): Buffer | undefined {
  if (typeof proof !== 'string' || !/^[0-9a-f]{64}$/.test(proof)) return undefined;
  return crypto.createHash('sha256').update(proof).digest();
}

function claimant(id: string, proof: unknown): boolean {
  const stored = claims.get(id);
  const digest = proofDigest(proof);
  return Boolean(stored && digest && crypto.timingSafeEqual(stored.digest, digest));
}

export type PairingState =
  | 'pending' | 'claimed' | 'confirmed' | 'completed' | 'expired' | 'cancelled';

export interface PairingView {
  id: string;
  code: string;
  state: PairingState;
  expiresAt: string;
  secondsRemaining: number;
  /** What the phone said it is, once it has claimed the code. */
  claim: { name: string; kind: string; platform: string } | null;
  hostConfirmed: boolean;
  clientConfirmed: boolean;
  /** What the QR encodes: where the secure listener is, the code, and the desktop's public key. */
  url: string | null;
  addresses: string[];
  /** The desktop key's fingerprint, shown on screen for a phone that typed the address instead of scanning. */
  fingerprint?: string;
  port?: number;
  /**
   * Whether a phone can reach this computer at all right now: `lan` when it is
   * on a wifi or wired network, `vpn-only` when the only address it has
   * belongs to a VPN tunnel, `none` when it has no network. `vpn` names a
   * connected VPN, which commonly stops other devices reaching this one.
   */
  network: { reach: 'lan' | 'vpn-only' | 'none'; vpn: string | null };
}

/**
 * Six digits from the CSPRNG.
 *
 * `randomInt` rather than `Math.random`, and a uniqueness check against live
 * sessions — a collision would hand one phone another's pairing session.
 */
async function freshCode(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const clash = await db.raw.pairingSession.findUnique({ where: { code } });
    if (!clash) return code;
    if (clash.expiresAt.getTime() < Date.now()) {
      await db.raw.pairingSession.delete({ where: { id: clash.id } }).catch(() => {});
      return code;
    }
  }
  throw new Error('Could not allocate a pairing code. Try again.');
}

/** The port the phone's browser should hit — the UI, not the API. */
let uiPort = 5173;
export function setPairingUiPort(p: number) {
  if (Number.isFinite(p) && p > 0) uiPort = p;
}

/** Supplied once the secure listener is up: its port and the desktop's key. */
let secure: { port: number; key: string; fingerprint: string } | null = null;
export function setPairingIdentity(v: typeof secure) { secure = v; }

function pairingUrl(code: string): string | null {
  const net = networkFacts();
  /* Only with a real network address first in the list. A QR that leads with
     a VPN adapter's address sends the phone's camera to a page that cannot
     load; no QR, and the reason on screen, is the honest answer until this
     computer is on a network the phone can join. */
  if (!net.lan.length || !secure) return null;
  const ips = [...net.lan, ...net.tunnel];
  /* Not a web link on purpose: it is read by the Sakhi app's own scanner, and
     a phone camera has nothing to open. The key is what lets the app know —
     before it sends the code or anything else — that it is talking to the
     computer whose screen it just looked at. */
  return `sakhi://pair?h=${ips.slice(0, 3).join(',')}&p=${secure.port}&c=${code}&k=${secure.key}`;
}
void uiPort;

function view(row: {
  id: string; code: string; state: string; expiresAt: Date;
  claimName: string | null; claimKind: string | null; claimPlatform: string | null;
  hostConfirmed: boolean; clientConfirmed: boolean;
}): PairingView {
  const remaining = Math.max(0, Math.ceil((row.expiresAt.getTime() - Date.now()) / 1000));
  const state = (remaining === 0 && row.state !== 'completed' && row.state !== 'cancelled' ? 'expired' : row.state) as PairingState;
  return {
    id: row.id,
    code: row.code,
    state,
    expiresAt: row.expiresAt.toISOString(),
    secondsRemaining: remaining,
    claim: row.claimName
      ? { name: row.claimName, kind: row.claimKind ?? 'mobile', platform: row.claimPlatform ?? 'unknown' }
      : null,
    hostConfirmed: row.hostConfirmed,
    clientConfirmed: row.clientConfirmed,
    url: pairingUrl(row.code),
    addresses: lanAddresses(),
    fingerprint: secure?.fingerprint,
    port: secure?.port,
    network: (() => {
      const n = networkFacts();
      return { reach: n.lan.length ? 'lan' as const : n.tunnel.length ? 'vpn-only' as const : 'none' as const, vpn: n.vpn };
    })(),
  };
}

/** Desktop: open a pairing window. */
export async function openSession(): Promise<PairingView> {
  await sweep();
  const code = await freshCode();
  const row = await db.raw.pairingSession.create({
    data: {
      workspaceId: WORKSPACE_ID,
      code,
      expiresAt: new Date(Date.now() + TTL_MS),
    },
  });
  return view(row);
}

export async function readSession(id: string): Promise<PairingView | null> {
  const row = await db.raw.pairingSession.findUnique({ where: { id } });
  return row ? view(row) : null;
}

export async function readClaim(id: string, proof: unknown): Promise<PairingView | null> {
  return claimant(id, proof) ? readSession(id) : null;
}

export async function cancelSession(id: string): Promise<void> {
  await serial(id, async () => {
    await db.raw.pairingSession.updateMany({
      where: { id, state: { in: ['pending', 'claimed', 'confirmed'] } },
      data: { state: 'cancelled', issuedToken: null },
    });
  });
}

export class PairingError extends Error {
  constructor(message: string, readonly code: 'expired' | 'unknown' | 'taken' | 'state') {
    super(message);
    this.name = 'PairingError';
  }
}

/**
 * Phone: claim a code.
 *
 * Returns the session so the phone can show "Desktop found — Windows Desktop"
 * and wait. It does NOT return a token; there is nothing here worth stealing.
 */
export async function claimCode(
  code: string,
  claim: { name: string; kind: string; platform: string },
  proof: unknown,
): Promise<PairingView> {
  const clean = code.replace(/\D/g, '');
  const digest = proofDigest(proof);
  if (!digest || clean.length !== 6) throw new PairingError('Scan the QR or enter the six-digit code in an updated Sakhi app.', 'state');
  const invitation = await db.raw.pairingSession.findUnique({ where: { code: clean } });
  if (!invitation) throw new PairingError('That code was not recognised.', 'unknown');
  return serial(invitation.id, async () => {
    const row = await db.raw.pairingSession.findUnique({ where: { id: invitation.id } });
    if (!row) throw new PairingError('That code was not recognised.', 'unknown');
    if (row.expiresAt.getTime() <= Date.now()) throw new PairingError('That code has expired.', 'expired');
    if (row.state === 'completed') throw new PairingError('That code has already been used.', 'taken');
    if (row.state === 'cancelled') throw new PairingError('Pairing was cancelled on the desktop.', 'state');
    if (row.state !== 'pending') {
      if (claimant(row.id, proof)) return view(row);
      throw new PairingError('Another device is already using that code. Open a fresh QR on the desktop.', 'taken');
    }

    const updated = await db.raw.pairingSession.update({
      where: { id: row.id },
      data: { state: 'claimed', claimName: claim.name, claimKind: claim.kind, claimPlatform: claim.platform },
    });
    claims.set(row.id, { digest, expiresAt: row.expiresAt.getTime() });
    return view(updated);
  });
}

/** Either side says yes. The claimant collects once both sides agree. */
export async function confirm(
  sessionId: string,
  side: 'host' | 'client',
  grants?: Partial<ScopeGrants>,
  proof?: unknown,
): Promise<PairingView> {
  return serial(sessionId, async () => {
    if (side === 'client' && !claimant(sessionId, proof)) {
      throw new PairingError('This phone did not claim that invitation.', 'unknown');
    }
    const row = await db.raw.pairingSession.findUnique({ where: { id: sessionId } });
    if (!row) throw new PairingError('That pairing session no longer exists.', 'unknown');
    if (row.state === 'completed') return view(row);
    if (row.expiresAt.getTime() <= Date.now()) throw new PairingError('That pairing session expired.', 'expired');
    if (row.state === 'cancelled') throw new PairingError('Pairing was cancelled.', 'state');
    const claim = claims.get(row.id);
    if (!claim) throw new PairingError('This invitation has no active phone. Open a fresh QR on the desktop.', 'state');
    if (row.state === 'confirmed') return view(row);

    const hostConfirmed = side === 'host' || row.hostConfirmed;
    const clientConfirmed = side === 'client' || row.clientConfirmed;
    const updated = await db.raw.pairingSession.update({
      where: { id: row.id },
      data: { hostConfirmed, clientConfirmed, state: hostConfirmed && clientConfirmed ? 'confirmed' : 'claimed' },
    });
    if (side === 'host' && !row.hostConfirmed) claim.grants = grants;
    return view(updated);
  });
}

/** The database stores only a token hash. Collection and device creation commit together. */
export async function collect(sessionId: string, proof: unknown): Promise<{ token: string; deviceId: string } | null> {
  return serial(sessionId, async () => {
    if (!claimant(sessionId, proof)) return null;
    const result = await db.raw.$transaction(async tx => {
      const row = await tx.pairingSession.findUnique({ where: { id: sessionId } });
      if (!row?.claimName || row.state !== 'confirmed' || !row.hostConfirmed || !row.clientConfirmed || row.expiresAt.getTime() <= Date.now()) return null;
      const { device, token } = await createDevice({
        name: row.claimName,
        kind: row.claimKind ?? 'mobile',
        platform: row.claimPlatform ?? 'unknown',
        grants: { ...DEFAULT_GRANTS, ...claims.get(row.id)?.grants },
      }, tx);
      await tx.pairingSession.update({ where: { id: row.id }, data: { state: 'completed', deviceId: device.id, issuedToken: null } });
      return { device, token };
    });
    if (!result) return null;
    claims.delete(sessionId);
    const { device, token } = result;
    await audit({
      deviceId: device.id,
      deviceName: device.name,
      kind: 'pairing',
      summary: `${device.name} was connected to this workspace`,
      detail: `${device.kind} · ${device.platform}`,
    });
    return { token, deviceId: device.id };
  });
}

/** Drops sessions that are long dead, so the code space stays free. */
export async function sweep(): Promise<void> {
  const now = Date.now();
  for (const [id, claim] of claims) if (claim.expiresAt <= now) claims.delete(id);
  await db.raw.pairingSession
    .deleteMany({ where: { expiresAt: { lt: new Date(now - 5 * 60_000) } } })
    .catch(() => {});
}
