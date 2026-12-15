import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  SERVER_CONFIG,
  hashSessionToken,
  isAdminAuthConfigured,
  verifyScryptPassword,
} from './config';
import { db } from './db';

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

export function checkLoginRateLimit(
  ip: string,
  username: string
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const now = Date.now();
  const keys = [`ip:${ip}`, `ip_user:${ip}:${username.toLowerCase()}`];

  for (const rateKey of keys) {
    const row = db
      .prepare('select * from login_rate_limits where rate_key = ?')
      .get(rateKey) as
      | { attempts: number; window_start: number; locked_until: number }
      | undefined;

    if (row && row.locked_until > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((row.locked_until - now) / 1000)),
      };
    }
  }
  return { allowed: true };
}

export function recordFailedLoginAttempt(ip: string, username: string): void {
  const now = Date.now();
  const keys = [`ip:${ip}`, `ip_user:${ip}:${username.toLowerCase()}`];

  for (const rateKey of keys) {
    const row = db
      .prepare('select * from login_rate_limits where rate_key = ?')
      .get(rateKey) as
      | { attempts: number; window_start: number; locked_until: number }
      | undefined;

    if (!row || now - row.window_start > SERVER_CONFIG.loginWindowMs) {
      db.prepare(
        `insert into login_rate_limits (rate_key, attempts, window_start, locked_until)
         values (?, 1, ?, 0)
         on conflict(rate_key) do update set attempts = 1, window_start = excluded.window_start, locked_until = 0`
      ).run(rateKey, now);
    } else {
      const nextAttempts = row.attempts + 1;
      const lockedUntil =
        nextAttempts >= SERVER_CONFIG.loginMaxFailures
          ? now + SERVER_CONFIG.loginWindowMs
          : 0;

      db.prepare(
        'update login_rate_limits set attempts = ?, locked_until = ? where rate_key = ?'
      ).run(nextAttempts, lockedUntil, rateKey);
    }
  }
}

export function clearLoginRateLimit(ip: string, username: string): void {
  db.prepare('delete from login_rate_limits where rate_key in (?, ?)').run(
    `ip:${ip}`,
    `ip_user:${ip}:${username.toLowerCase()}`
  );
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

  // Always run scrypt verification to prevent username enumeration via timing
  const passwordMatches = verifyScryptPassword(
    password,
    SERVER_CONFIG.adminPasswordHash
  );

  return usernameMatches && passwordMatches;
}

export function createAdminSession(username: string, userAgent: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const expiresAt = now + SERVER_CONFIG.sessionTtlMs;

  // Prune expired sessions opportunistically
  db.prepare('delete from admin_sessions where expires_at <= ?').run(now);

  db.prepare(
    `insert into admin_sessions (token_hash, username, role, created_at, expires_at, user_agent)
     values (?, ?, 'admin', ?, ?, ?)`
  ).run(tokenHash, username, now, expiresAt, userAgent.slice(0, 250));

  return rawToken;
}

export function destroyAdminSession(rawToken: string | undefined): void {
  if (!rawToken) return;
  try {
    const tokenHash = hashSessionToken(rawToken);
    db.prepare('delete from admin_sessions where token_hash = ?').run(tokenHash);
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

  // Non-browser curl/API calls without Origin/Referer still carry valid HttpOnly cookie,
  // or require custom header if browser-initiated. Allow non-Origin requests with valid cookie.
  return true;
}

export function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!isAdminAuthConfigured()) {
    res.status(503).json({
      error: 'Admin authentication is not configured on the server.',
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
  const row = db
    .prepare('select * from admin_sessions where token_hash = ?')
    .get(tokenHash) as
    | { token_hash: string; username: string; role: string; expires_at: number }
    | undefined;

  if (!row || row.expires_at <= Date.now()) {
    if (row) {
      db.prepare('delete from admin_sessions where token_hash = ?').run(tokenHash);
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
}

export function getCookieToken(req: Request): string | undefined {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SERVER_CONFIG.sessionCookieName];
}
