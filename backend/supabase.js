'use strict';

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { createClient } = require('@supabase/supabase-js');

const ENV_PATH = path.join(__dirname, '.env');

function loadEnv() {
  if (process.env.CONNECTION_URI) return;

  if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(ENV_PATH);
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  if (!fs.existsSync(ENV_PATH)) return;

  const content = fs.readFileSync(ENV_PATH, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && !(key in process.env)) process.env[key] = value;
  }
}

loadEnv();

const connectionUri = process.env.CONNECTION_URI;

if (!connectionUri) {
  throw new Error(
    'Falta CONNECTION_URI en el .env. Copia la cadena de conexión de Supabase (Project Settings → Database → Connection string).'
  );
}

let parsedUri;
try {
  parsedUri = new URL(connectionUri);
} catch (error) {
  throw new Error('CONNECTION_URI no es una URL de conexión válida.');
}

if (!['postgres:', 'postgresql:'].includes(parsedUri.protocol)) {
  throw new Error('CONNECTION_URI debe comenzar con postgres:// o postgresql://.');
}

const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
const isLocal = localHosts.has(parsedUri.hostname);

const isTransactionPooler =
  parsedUri.port === '6543' || /(^|\.)pooler\.supabase\.com$/i.test(parsedUri.hostname);

const ssl =
  isLocal || process.env.PG_SSL === 'disable'
    ? false
    : { rejectUnauthorized: process.env.PG_SSL_STRICT === 'true' };

const poolMax = Number(process.env.PG_POOL_MAX) || (isTransactionPooler ? 5 : 10);
const queryTimeout = Number(process.env.PG_QUERY_TIMEOUT) || 15_000;
const statementTimeout = Number(process.env.PG_STATEMENT_TIMEOUT) || 15_000;

const pool = new Pool({
  connectionString: connectionUri,
  ssl,
  max: poolMax,
  idleTimeoutMillis:
    Number(process.env.PG_IDLE_TIMEOUT) || (isTransactionPooler ? 10_000 : 30_000),
  connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT) || 10_000,
  query_timeout: queryTimeout,
  keepAlive: true,
  application_name: 'tenz',
});

const poolInfo = {
  mode: isTransactionPooler ? 'transaction-pooler' : 'session-direct',
  host: parsedUri.hostname,
  port: Number(parsedUri.port) || 5432,
  database: parsedUri.pathname.replace(/^\//, '') || 'postgres',
  max: poolMax,
  queryTimeout,
  statementTimeout,
};

pool.on('error', (error) => {
  console.error('[supabase] Error en una conexión inactiva:', error.message);
});

function deriveSupabaseUrl(uri) {
  try {
    const url = new URL(uri);
    const pooler = url.username.match(/^postgres\.([a-z0-9]+)$/i);
    if (pooler) return `https://${pooler[1]}.supabase.co`;

    const direct = url.hostname.match(/^(?:db\.)?([a-z0-9]+)\.supabase\.co$/i);
    if (direct) return `https://${direct[1]}.supabase.co`;
  } catch (error) {
  }
  return '';
}

const supabaseUrl = (
  process.env.SUPABASE_URL || deriveSupabaseUrl(connectionUri)
).replace(/\/+$/, '');

const supabaseKey =
  process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';

const supabaseSecretKey =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const MEDIA_BUCKET =
  String(process.env.SUPABASE_STORAGE_BUCKET || 'tenz-media').trim() || 'tenz-media';

let authClient = null;
let adminClient = null;

function isSupabaseAuthConfigured() {
  return Boolean(supabaseUrl && supabaseKey);
}

function getSupabaseAuth() {
  if (!isSupabaseAuthConfigured()) {
    const error = new Error(
      'Falta configurar Supabase Auth. Agrega SUPABASE_ANON_KEY (y opcionalmente SUPABASE_URL) al .env.'
    );
    error.status = 503;
    error.expose = true;
    throw error;
  }

  if (!authClient) {
    authClient = createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  return authClient;
}

function isSupabaseAdminConfigured() {
  return Boolean(supabaseUrl && supabaseSecretKey);
}

function getSupabaseAdmin() {
  if (!isSupabaseAdminConfigured()) {
    const error = new Error(
      'Falta SUPABASE_SECRET_KEY (o SUPABASE_SERVICE_ROLE_KEY) en el .env para administrar Storage.'
    );
    error.status = 503;
    error.expose = true;
    throw error;
  }

  if (!adminClient) {
    adminClient = createClient(supabaseUrl, supabaseSecretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  return adminClient;
}

function storagePublicUrl(storagePath, bucket = MEDIA_BUCKET) {
  const clean = String(storagePath || '').trim();
  if (!clean) return null;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (!supabaseUrl) return null;

  let normalized = clean.replace(/^\/+/, '');
  const bucketPrefix = `${bucket}/`;
  if (normalized.startsWith(bucketPrefix)) {
    normalized = normalized.slice(bucketPrefix.length);
  }
  if (!normalized) return null;

  const encodedPath = normalized
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  return `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
}

function publicAuthUser(user) {
  if (!user) return null;

  const metadata = user.user_metadata || {};
  const email = user.email || '';
  const name = String(
    metadata.name || metadata.full_name || email.split('@')[0] || 'Cliente'
  ).trim();

  return {
    id: user.id,
    name,
    email,
    createdAt: user.created_at || new Date().toISOString(),
  };
}

function query(text, params) {
  if (typeof text !== 'string') {
    throw new TypeError('query() espera un string SQL; no uses prepared statements con nombre.');
  }
  return pool.query(text, params);
}

function getClient() {
  return pool.connect();
}

async function withTransaction(callback, { readOnly = false } = {}) {
  if (typeof callback !== 'function') {
    throw new TypeError('withTransaction() espera una función.');
  }

  const client = await pool.connect();

  try {
    await client.query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN');

    await client.query('select set_config($1, $2, true)', [
      'statement_timeout',
      String(statementTimeout),
    ]);

    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('[supabase] No se pudo revertir la transacción:', rollbackError.message);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function testConnection() {
  try {
    const { rows } = await query('select now() as now');
    return { ok: true, mode: poolInfo.mode, serverTime: rows[0].now };
  } catch (error) {
    return { ok: false, mode: poolInfo.mode, error: error.message };
  }
}

function closePool() {
  return pool.end();
}

module.exports = {
  pool,
  poolInfo,
  isTransactionPooler,
  query,
  getClient,
  withTransaction,
  testConnection,
  closePool,
  supabaseUrl,
  MEDIA_BUCKET,
  storagePublicUrl,
  getSupabaseAuth,
  isSupabaseAuthConfigured,
  getSupabaseAdmin,
  isSupabaseAdminConfigured,
  publicAuthUser,
};
