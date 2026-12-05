import crypto from 'crypto';
import { NextFunction, Response } from 'express';
import { AuthRequest } from './authMiddleware.ts';
import { ADMIN_EMAIL } from './firebaseAdmin.ts';

export type AdminRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'SUPPORT_MANAGER'
  | 'FINANCE_MANAGER'
  | 'TECHNICAL_MANAGER'
  | 'SUPPORT_AGENT'
  | 'EMAIL_ADMIN';

export type AdminPermission =
  | 'overview:read'
  | 'users:manage'
  | 'projects:manage'
  | 'ai:manage'
  | 'billing:manage'
  | 'credits:manage'
  | 'ads:manage'
  | 'seo:manage'
  | 'email:manage'
  | 'downloads:manage'
  | 'support:manage'
  | 'roles:manage'
  | 'settings:manage'
  | 'reports:export'
  | 'audit:read';

export const ROLE_DEFAULT_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  SUPER_ADMIN: [
    'overview:read',
    'users:manage',
    'projects:manage',
    'ai:manage',
    'billing:manage',
    'credits:manage',
    'ads:manage',
    'seo:manage',
    'email:manage',
    'downloads:manage',
    'support:manage',
    'roles:manage',
    'settings:manage',
    'reports:export',
    'audit:read',
  ],
  ADMIN: [
    'overview:read',
    'users:manage',
    'projects:manage',
    'billing:manage',
    'credits:manage',
    'ads:manage',
    'seo:manage',
    'downloads:manage',
    'support:manage',
    'reports:export',
    'audit:read',
  ],
  SUPPORT_MANAGER: ['overview:read', 'users:manage', 'support:manage', 'email:manage'],
  FINANCE_MANAGER: ['overview:read', 'billing:manage', 'credits:manage', 'ads:manage', 'reports:export', 'audit:read'],
  TECHNICAL_MANAGER: ['overview:read', 'projects:manage', 'ai:manage', 'seo:manage', 'downloads:manage', 'audit:read'],
  SUPPORT_AGENT: ['support:manage'],
  EMAIL_ADMIN: ['overview:read', 'email:manage'],
};

export interface AdminMember {
  email: string;
  displayName: string;
  role: AdminRole;
  customPermissions?: AdminPermission[];
  active: boolean;
  totpEnabled: boolean;
  totpSecret?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AdminSessionRecord {
  token: string;
  email: string;
  uid: string;
  role: AdminRole;
  permissions: AdminPermission[];
  twoFactorVerified: boolean;
  createdAtMs: number;
  lastActiveAtMs: number;
}

const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const adminSessions = new Map<string, AdminSessionRecord>();
const failedLoginBuckets = new Map<string, { count: number; resetAtMs: number }>();

export function hashSecretScrypt(secret: string, salt?: string): string {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, s, 64).toString('hex');
  return `${s}:${derived}`;
}

export function verifySecretScrypt(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  const derived = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secretBase32: string, stepOffset = 0): string {
  const key = decodeBase32(secretBase32);
  const step = Math.floor(Date.now() / 1000 / 30) + stepOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, candidate: string): boolean {
  const clean = candidate.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secretBase32, offset);
    if (crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

export function recordFailedAdminAttempt(key: string): { locked: boolean; remainingMs: number } {
  const now = Date.now();
  const entry = failedLoginBuckets.get(key);
  if (!entry || entry.resetAtMs < now) {
    failedLoginBuckets.set(key, { count: 1, resetAtMs: now + 15 * 60 * 1000 });
    return { locked: false, remainingMs: 0 };
  }
  entry.count += 1;
  if (entry.count >= 6) {
    return { locked: true, remainingMs: entry.resetAtMs - now };
  }
  return { locked: false, remainingMs: 0 };
}

export function isAdminRateLimited(key: string): boolean {
  const entry = failedLoginBuckets.get(key);
  if (!entry) return false;
  if (entry.resetAtMs < Date.now()) {
    failedLoginBuckets.delete(key);
    return false;
  }
  return entry.count >= 6;
}

export function clearFailedAdminAttempts(key: string): void {
  failedLoginBuckets.delete(key);
}

export function createAdminSession(params: {
  email: string;
  uid: string;
  role: AdminRole;
  permissions: AdminPermission[];
  twoFactorVerified: boolean;
}): AdminSessionRecord {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const session: AdminSessionRecord = {
    token,
    email: params.email,
    uid: params.uid,
    role: params.role,
    permissions: params.permissions,
    twoFactorVerified: params.twoFactorVerified,
    createdAtMs: now,
    lastActiveAtMs: now,
  };
  adminSessions.set(token, session);
  return session;
}

export function getActiveAdminSession(token: string): AdminSessionRecord | null {
  const sess = adminSessions.get(token);
  if (!sess) return null;
  if (Date.now() - sess.lastActiveAtMs > SESSION_IDLE_TIMEOUT_MS) {
    adminSessions.delete(token);
    return null;
  }
  sess.lastActiveAtMs = Date.now();
  return sess;
}

export function revokeAdminSession(token: string): void {
  adminSessions.delete(token);
}

export function isAuthorizedSuperAdminEmail(email?: string): boolean {
  return Boolean(email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase());
}

export interface AdminAuthRequest extends AuthRequest {
  adminSession?: AdminSessionRecord;
}

export function requireAdminPermission(permission?: AdminPermission) {
  return (req: AdminAuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !req.user.email || req.user.email_verified !== true) {
      res.status(403).json({ error: 'Verified identity required for admin access.' });
      return;
    }

    const sessionToken = String(req.headers['x-admin-session'] || '').trim();
    if (!sessionToken) {
      res.status(401).json({ error: 'Admin session missing or expired. Please authenticate at /admin.' });
      return;
    }

    const session = getActiveAdminSession(sessionToken);
    if (!session || session.email.toLowerCase() !== req.user.email.toLowerCase()) {
      res.status(401).json({ error: 'Admin session expired due to inactivity. Please re-authenticate.' });
      return;
    }

    if (!session.twoFactorVerified) {
      res.status(403).json({ error: 'Two-factor verification required before performing admin actions.' });
      return;
    }

    if (permission && session.role !== 'SUPER_ADMIN' && !session.permissions.includes(permission)) {
      res.status(403).json({ error: `Missing administrator permission: ${permission}` });
      return;
    }

    req.adminSession = session;
    next();
  };
}
