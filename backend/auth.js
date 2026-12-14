/**
 * TENZ — Identidad sin estado.
 *
 * En Vercel cada petición puede ejecutarse en una instancia distinta, así que
 * no se guardan sesiones en memoria ni se usan cookies entre dominios:
 *
 * - Usuarios reales: el navegador obtiene un access token de Supabase Auth y
 *   el backend lo valida contra Supabase.
 * - Invitados: el navegador genera un guest token estable (localStorage) que
 *   identifica su carrito en PostgreSQL.
 * - Cuenta demo: token HMAC firmado con AUTH_SECRET (no existe en Supabase).
 */

'use strict';

const crypto = require('crypto');
const {
  getSupabaseAuth,
  isSupabaseAuthConfigured,
  publicAuthUser,
} = require('./supabase');
const { httpError } = require('./utils');

const DEMO_EMAIL = 'demo@tenz.mx';
const DEMO_PASSWORD = 'tenz1234';
const DEMO_USER_ID = 'usr_demo_001';
const DEMO_TOKEN_TTL = 1000 * 60 * 60 * 24 * 7; // 7 días

let demoUser = null;

/* -------------------------------------------------------------------------- */
/*  Cuenta demo                                                               */
/* -------------------------------------------------------------------------- */

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  try {
    const candidate = crypto.scryptSync(String(password), salt, 64);
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), candidate);
  } catch (error) {
    return false;
  }
}

function getDemoUser() {
  if (!demoUser) {
    const { salt, hash } = hashPassword(DEMO_PASSWORD);
    demoUser = {
      id: DEMO_USER_ID,
      name: 'Alex Demo',
      email: DEMO_EMAIL,
      salt,
      hash,
      createdAt: '2026-09-01T18:00:00.000Z',
    };
  }
  return demoUser;
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

function isDemoAuthConfigured() {
  return Boolean(String(process.env.AUTH_SECRET || '').trim());
}

function demoSecret() {
  const secret = String(process.env.AUTH_SECRET || '').trim();
  if (!secret) {
    throw httpError(503, 'La cuenta demo no está configurada (falta AUTH_SECRET).');
  }
  return secret;
}

function signDemoToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      exp: Date.now() + DEMO_TOKEN_TTL,
    })
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', demoSecret())
    .update(`demo.${payload}`)
    .digest('base64url');

  return `demo.${payload}.${signature}`;
}

function verifyDemoToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'demo') return null;

  const [, payload, signature] = parts;

  let expected;
  try {
    expected = crypto
      .createHmac('sha256', demoSecret())
      .update(`demo.${payload}`)
      .digest('base64url');
  } catch (error) {
    return null;
  }

  const received = Buffer.from(signature);
  const valid = Buffer.from(expected);
  if (received.length !== valid.length || !crypto.timingSafeEqual(received, valid)) {
    return null;
  }

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch (error) {
    return null;
  }

  if (!data || data.sub !== DEMO_USER_ID || !data.exp || Date.now() > Number(data.exp)) {
    return null;
  }

  return {
    id: data.sub,
    name: data.name,
    email: data.email,
    createdAt: data.createdAt,
  };
}

/**
 * Valida las credenciales de la cuenta demo.
 * @returns {object|null} Usuario demo si coincide, null si no.
 */
function demoLogin(email, password) {
  if (String(email || '').toLowerCase() !== DEMO_EMAIL) return null;
  const user = getDemoUser();
  if (!verifyPassword(password, user.salt, user.hash)) return null;
  return user;
}

/* -------------------------------------------------------------------------- */
/*  Supabase Auth                                                             */
/* -------------------------------------------------------------------------- */

/** Valida un access token de Supabase y devuelve el usuario público. */
async function verifySupabaseToken(token) {
  if (!isSupabaseAuthConfigured()) return null;

  try {
    const { data, error } = await getSupabaseAuth().auth.getUser(token);
    if (error || !data || !data.user) return null;
    return publicAuthUser(data.user);
  } catch (error) {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Middleware de identidad                                                   */
/* -------------------------------------------------------------------------- */

function guestTokenFrom(req) {
  const raw = String(req.get('x-guest-token') || '').trim();
  if (/^[A-Za-z0-9_-]{16,64}$/.test(raw)) return raw;
  return crypto.randomUUID();
}

/**
 * Adjunta `req.session = { id, authUser }` a cada petición.
 * Mantiene la forma que ya consume `db.js` (carrito y pedidos).
 */
async function identityMiddleware(req, res, next) {
  const guestToken = guestTokenFrom(req);
  const header = String(req.get('authorization') || '');
  const match = header.match(/^Bearer\s+(.+)$/i);

  let user = null;

  if (match) {
    const token = match[1].trim();
    if (token.startsWith('demo.')) {
      user = verifyDemoToken(token);
    } else {
      user = await verifySupabaseToken(token);
    }
    if (!user) req.authError = 'invalid_token';
  }

  req.session = { id: guestToken, authUser: user };
  res.setHeader('X-Guest-Token', guestToken);
  next();
}

module.exports = {
  DEMO_EMAIL,
  publicUser,
  isDemoAuthConfigured,
  demoLogin,
  signDemoToken,
  verifyDemoToken,
  verifySupabaseToken,
  identityMiddleware,
};
