import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const isServerless = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);

const runtimeRoot = isServerless
  ? path.join(os.tmpdir(), 'kopiqo-runtime')
  : path.resolve(process.cwd(), 'server');

export const SERVER_CONFIG = {
  port: Number(process.env.PORT || 4173),
  apiPort: Number(process.env.API_PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isServerless,
  cookieSecure: process.env.COOKIE_SECURE === 'true' || isServerless,
  adminUsername: (process.env.KOPIQO_ADMIN_USERNAME || '').trim(),
  adminPasswordHash: (process.env.KOPIQO_ADMIN_PASSWORD_HASH || '').trim(),
  sessionSecret: (process.env.KOPIQO_SESSION_SECRET || '').trim(),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  supabaseServiceKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  sessionCookieName: 'kopiqo_admin_session',
  sessionTtlMs: 8 * 60 * 60 * 1000,
  loginWindowMs: 15 * 60 * 1000,
  loginMaxFailures: 5,
  dataDir: isServerless
    ? path.join(runtimeRoot, 'data')
    : path.join(runtimeRoot, 'data'),
  privateStorageDir: isServerless
    ? path.join(runtimeRoot, 'private')
    : path.join(runtimeRoot, 'storage', 'private'),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(SERVER_CONFIG.supabaseUrl && SERVER_CONFIG.supabaseServiceKey);
}

export function isAdminAuthConfigured(): boolean {
  return Boolean(
    SERVER_CONFIG.adminUsername &&
      SERVER_CONFIG.adminPasswordHash.startsWith('scrypt$') &&
      SERVER_CONFIG.sessionSecret.length >= 32
  );
}

export function verifyScryptPassword(
  candidatePassword: string,
  storedHash: string
): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, keyHex] = parts;
  if (!saltHex || !keyHex) return false;

  try {
    const expectedKey = Buffer.from(keyHex, 'hex');
    const derivedKey = crypto.scryptSync(candidatePassword, saltHex, expectedKey.length);
    if (derivedKey.length !== expectedKey.length) return false;
    return crypto.timingSafeEqual(derivedKey, expectedKey);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return crypto
    .createHmac('sha256', SERVER_CONFIG.sessionSecret)
    .update(token)
    .digest('hex');
}

export function hashSha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}
