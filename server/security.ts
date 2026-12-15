import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  SERVER_CONFIG,
  hashSessionToken,
  isAdminAuthConfigured,
  verifyScryptPassword,
} from './config.js';
import {
  clearRateLimitRecords,
  deleteAdminSessionFromDb,
  getAdminSessionFromDb,
  getRateLimitRecord,
  saveAdminSessionInDb,
  upsertRateLimitRecord,
} from './db.js';

export interface AuthenticatedAdmin {
  username: string;
  role: 'admin';
  sessionTokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdmin;
    }
  }
}

export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}

function parseCookies(headerValue: string | undefined): Record<string, string> {
  if (!headerValue) return {};
  const result: Record<string, string> = {};
  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

export function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export async function checkLoginRateLimit(
  ip: string,
  username: string
): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
  const now = Date.now();
  const keys = [`ip:${ip}`, `ip_user:${ip}:${username.toLowerCase()}`];

  for (const rateKey of keys) {
    const row = await getRateLimitRecord(rateKey);
    if (row && row.lockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((row.lockedUntil - now) / 1000)),
      };
    }
  }
  return { allowed: true };
}

export async function recordFailedLoginAttempt(
  ip: string,
  username: string
): Promise<void> {
  const now = Date.now();
  const keys = [`ip:${ip}`, `ip_user:${ip}:${username.toLowerCase()}`];

  for (const rateKey of keys) {
    const row = await getRateLimitRecord(rateKey);
    if (!row || now - row.windowStart > SERVER_CONFIG.loginWindowMs) {
      await upsertRateLimitRecord(rateKey, {
        attempts: 1,
        windowStart: now,
        lockedUntil: 0,
      });
    } else {
      const nextAttempts = row.attempts + 1;
      const lockedUntil =
        nextAttempts >= SERVER_CONFIG.loginMaxFailures
          ? now + SERVER_CONFIG.loginWindowMs
          : 0;
      await upsertRateLimitRecord(rateKey, {
        attempts: nextAttempts,
        windowStart: row.windowStart,
        lockedUntil,
      });
    }
  }
}

export async function clearLoginRateLimit(
  ip: string,
  username: string
): Promise<void> {
  await clearRateLimitRecords([
    `ip:${ip}`,
    `ip_user:${ip}:${username.toLowerCase()}`,
  ]);
}

export function authenticateAdminCredentials(
  username: string,
  password: string
): boolean {
  if (!isAdminAuthConfigured()) return false;

  const expectedUserBuf = Buffer.from(SERVER_CONFIG.adminUsername, 'utf8');
  const candidateUserBuf = Buffer.from(username.trim(), 'utf8');
  const usernameMatches =
    expectedUserBuf.length === candidateUserBuf.length &&
    crypto.timingSafeEqual(expectedUserBuf, candidateUserBuf);

  const passwordMatches = verifyScryptPassword(
    password,
    SERVER_CONFIG.adminPasswordHash
  );

  return usernameMatches && passwordMatches;
}

export async function createAdminSession(
  username: string,
  userAgent: string
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const expiresAt = now + SERVER_CONFIG.sessionTtlMs;

  await saveAdminSessionInDb({
    tokenHash,
    username,
    role: 'admin',
    createdAt: now,
    expiresAt,
    userAgent: userAgent.slice(0, 250),
  });

  return rawToken;
}

export async function destroyAdminSession(
  rawToken: string | undefined
): Promise<void> {
  if (!rawToken) return;
  try {
    const tokenHash = hashSessionToken(rawToken);
    await deleteAdminSessionFromDb(tokenHash);
  } catch {
    // Ignore invalid session secret edge cases
  }
}

export function formatSessionCookie(
  value: string,
  req: Request,
  maxAgeSeconds: number
): string {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    SERVER_CONFIG.cookieSecure;
  const parts = [
    `${SERVER_CONFIG.sessionCookieName}=${encodeURIComponent(value)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function isSameOriginMutation(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const host = req.headers.host;
  if (!host) return false;

  const origin = req.headers.origin;
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  return true;
}

export async function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!isAdminAuthConfigured()) {
      res.status(503).json({
        error:
          'Admin authentication is not configured in server environment variables.',
      });
      return;
    }

    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SERVER_CONFIG.sessionCookieName];
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const row = await getAdminSessionFromDb(tokenHash);

    if (!row || row.expiresAt <= Date.now()) {
      if (row) {
        await deleteAdminSessionFromDb(tokenHash);
      }
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }

    if (row.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: admin role required.' });
      return;
    }

    if (!isSameOriginMutation(req)) {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }

    req.admin = {
      username: row.username,
      role: 'admin',
      sessionTokenHash: tokenHash,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function getCookieToken(req: Request): string | undefined {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SERVER_CONFIG.sessionCookieName];
}
