import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export type AppRole = 'Farmer' | 'Agricultural Officer' | 'Administrator';

export interface SessionUser {
  id: string;
  authUid?: string;
  name: string;
  email: string;
  phone?: string;
  role: AppRole;
  county: string;
  avatar?: string;
  farmName?: string;
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedPublicClient: SupabaseClient | null = null;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let ephemeralSessionSecret: string | null = null;

export function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();
  const jwksUrl = (
    process.env.SUPABASE_JWKS_URL ||
    (url ? `${url.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json` : '')
  ).trim();

  return {
    url,
    publishableKey,
    secretKey,
    jwksUrl,
    configured: Boolean(url && secretKey && publishableKey)
  };
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.secretKey) return null;
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(cfg.url, cfg.secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });
  }
  return cachedAdminClient;
}

export function getSupabasePublic(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.publishableKey) return null;
  if (!cachedPublicClient) {
    cachedPublicClient = createClient(cfg.url, cfg.publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });
  }
  return cachedPublicClient;
}

export async function getSupabaseConnectionStatus() {
  const cfg = getSupabaseConfig();
  if (!cfg.configured) {
    return { configured: false, connected: false, project: cfg.url || null, error: 'Supabase credentials are not configured' };
  }

  try {
    const admin = getSupabaseAdmin();
    if (!admin) throw new Error('Supabase Admin client is not configured');
    // A harmless read verifies both the Supabase project and the application schema.
    const { error } = await admin.from('users').select('id', { head: true, count: 'exact' });
    if (error) throw error;
    return { configured: true, connected: true, project: new URL(cfg.url).hostname, error: null };
  } catch (error: any) {
    return { configured: true, connected: false, project: (() => { try { return new URL(cfg.url).hostname; } catch { return 'Invalid project URL'; } })(), error: error.message || 'Supabase connection failed' };
  }
}

function getSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (!ephemeralSessionSecret) {
    ephemeralSessionSecret = crypto.randomBytes(48).toString('hex');
  }
  return ephemeralSessionSecret;
}

export function normalizeAppRole(raw?: string | null): AppRole {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'administrator' || val === 'admin') return 'Administrator';
  if (val === 'agricultural officer' || val === 'officer') return 'Agricultural Officer';
  return 'Farmer';
}

export async function verifySupabaseJwt(token: string) {
  const cfg = getSupabaseConfig();
  if (!cfg.jwksUrl || !cfg.url) {
    throw new Error('Supabase JWKS configuration is missing');
  }
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(new URL(cfg.jwksUrl));
  }
  const issuer = `${cfg.url.replace(/\/$/, '')}/auth/v1`;
  const { payload } = await jwtVerify(token, cachedJwks, {
    issuer,
    audience: 'authenticated'
  });
  return payload;
}

export const SESSION_COOKIE_NAME = 'cofai_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

interface SignedSessionPayload {
  id: string;
  authUid?: string;
  email: string;
  name: string;
  role: AppRole;
  county: string;
  farmName?: string;
  phone?: string;
  exp: number;
}

export function createSessionToken(user: SessionUser): string {
  const payload: SignedSessionPayload = {
    id: user.id,
    authUid: user.authUid,
    email: user.email,
    name: user.name,
    role: normalizeAppRole(user.role),
    county: user.county,
    farmName: user.farmName,
    phone: user.phone,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token?: string | null): SessionUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedSessionPayload;
    if (!parsed || !parsed.id || !parsed.email || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      id: parsed.id,
      authUid: parsed.authUid,
      email: parsed.email,
      name: parsed.name,
      role: normalizeAppRole(parsed.role),
      county: parsed.county || 'Kiambu County',
      farmName: parsed.farmName || '',
      phone: parsed.phone || ''
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[name] = decodeURIComponent(val);
    } catch {
      cookies[name] = val;
    }
  }
  return cookies;
}

export async function listSupabaseAuthUsers(): Promise<any[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  try {
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error || !data) return [];
    return data.users || [];
  } catch {
    return [];
  }
}

export async function signInWithSupabaseAuth(email: string, password: string) {
  const client = getSupabasePublic();
  if (!client) {
    throw new Error('Supabase Auth client is not configured');
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });

  if (error || !data?.session?.access_token || !data.user) {
    throw new Error(error?.message || 'Invalid email or password');
  }

  const verifiedClaims = await verifySupabaseJwt(data.session.access_token);
  const appMeta = (data.user.app_metadata || verifiedClaims.app_metadata || {}) as Record<string, any>;
  const userMeta = (data.user.user_metadata || verifiedClaims.user_metadata || {}) as Record<string, any>;

  const role = normalizeAppRole(appMeta.role || userMeta.role);
  const appUserId = String(appMeta.app_user_id || userMeta.app_user_id || data.user.id);

  return {
    authUser: data.user,
    verifiedClaims,
    role,
    appUserId,
    name: String(userMeta.name || data.user.email?.split('@')[0] || 'CofAI User'),
    county: String(userMeta.county || 'Kiambu County'),
    farmName: String(userMeta.farm_name || userMeta.farmName || ''),
    phone: String(userMeta.phone || '')
  };
}

export async function registerFarmerInSupabaseAuth(input: {
  id: string;
  name: string;
  email: string;
  password: string;
  phone?: string;
  county: string;
  farmName?: string;
}) {
  return createUserInSupabaseAuth({
    ...input,
    role: 'Farmer'
  });
}

export async function createUserInSupabaseAuth(input: {
  id: string;
  name: string;
  email: string;
  password: string;
  role: AppRole;
  phone?: string;
  county: string;
  farmName?: string;
}) {
  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new Error('Supabase Admin client is not configured');
  }

  const normalizedRole = normalizeAppRole(input.role);
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    email_confirm: true,
    app_metadata: {
      role: normalizedRole,
      app_user_id: input.id
    },
    user_metadata: {
      name: input.name,
      role: normalizedRole,
      app_user_id: input.id,
      county: input.county,
      farm_name: input.farmName || '',
      phone: input.phone || ''
    }
  });

  if (error || !data?.user) {
    throw new Error(error?.message || 'Could not create user account');
  }

  return data.user;
}

export async function findSupabaseAuthUserByEmail(email: string): Promise<any | null> {
  const normalized = (email || '').trim().toLowerCase();
  if (!normalized) return null;
  const users = await listSupabaseAuthUsers();
  return users.find(u => String(u.email || '').toLowerCase() === normalized) || null;
}

export async function updateSupabaseAuthUser(authUid: string, updates: {
  appUserId?: string;
  name?: string;
  role?: AppRole;
  county?: string;
  phone?: string;
  farmName?: string;
  password?: string;
}) {
  const admin = getSupabaseAdmin();
  if (!admin || !authUid) return;

  const { data: existing } = await admin.auth.admin.getUserById(authUid);
  const prevAppMeta = (existing?.user?.app_metadata || {}) as Record<string, any>;
  const prevUserMeta = (existing?.user?.user_metadata || {}) as Record<string, any>;

  const nextRole = updates.role ? normalizeAppRole(updates.role) : prevAppMeta.role;
  const payload: Record<string, any> = {
    app_metadata: {
      ...prevAppMeta,
      ...(nextRole ? { role: nextRole } : {}),
      ...(updates.appUserId ? { app_user_id: updates.appUserId } : {})
    },
    user_metadata: {
      ...prevUserMeta,
      ...(updates.name ? { name: updates.name } : {}),
      ...(nextRole ? { role: nextRole } : {}),
      ...(updates.county ? { county: updates.county } : {}),
      ...(updates.phone !== undefined ? { phone: updates.phone } : {}),
      ...(updates.farmName !== undefined ? { farm_name: updates.farmName } : {})
    }
  };

  if (updates.password && updates.password.length >= 8) {
    payload.password = updates.password;
  }

  const { error } = await admin.auth.admin.updateUserById(authUid, payload);
  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteSupabaseAuthUser(authUid: string): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin || !authUid) return;
  const { error } = await admin.auth.admin.deleteUser(authUid);
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateSupabaseAuthProfile(authUid: string, updates: {
  name?: string;
  county?: string;
  phone?: string;
  farmName?: string;
}) {
  const admin = getSupabaseAdmin();
  if (!admin || !authUid) return;
  try {
    await updateSupabaseAuthUser(authUid, updates);
  } catch (err) {
    console.warn('[Supabase Auth] Profile metadata sync warning:', err);
  }
}

export async function sendSupabasePasswordReset(email: string, redirectTo?: string) {
  const client = getSupabasePublic();
  if (!client) throw new Error('Supabase Auth client is not configured');
  const { error } = await client.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    redirectTo ? { redirectTo } : undefined
  );
  if (error) throw new Error(error.message);
}
