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

/* -------------------------------------------------------------------------- */
/*  Pool de conexiones                                                        */
/* -------------------------------------------------------------------------- */

const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
const isLocal = localHosts.has(parsedUri.hostname);

// El puerto 6543 del pooler de Supabase trabaja en transaction mode: cada
// transacción puede caer en un backend distinto. Por eso no se debe guardar
// estado de sesión ni usar prepared statements con nombre entre transacciones.
const isTransactionPooler =
  parsedUri.port === '6543' || /(^|\.)pooler\.supabase\.com$/i.test(parsedUri.hostname);

// Supabase exige TLS en sus conexiones remotas. El pooler presenta una cadena
// de certificados que Node no valida por defecto, así que se desactiva la
// verificación estricta; se puede activar con PG_SSL_STRICT=true.
const ssl =
  isLocal || process.env.PG_SSL === 'disable'
    ? false
    : { rejectUnauthorized: process.env.PG_SSL_STRICT === 'true' };

// En transaction pooling conviene un pool pequeño: PgBouncer ya multiplexa
// las conexiones contra PostgreSQL. Se puede ajustar con PG_POOL_MAX.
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

// Un error en un cliente inactivo no debe tumbar el proceso.
pool.on('error', (error) => {
  console.error('[supabase] Error en una conexión inactiva:', error.message);
});

/* -------------------------------------------------------------------------- */
/*  Supabase Auth                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Deduce la URL del proyecto a partir de la cadena de PostgreSQL.
 * Funciona con el pooler (usuario postgres.<ref>) y con la conexión
 * directa (host db.<ref>.supabase.co).
 */
function deriveSupabaseUrl(uri) {
  try {
    const url = new URL(uri);
    const pooler = url.username.match(/^postgres\.([a-z0-9]+)$/i);
    if (pooler) return `https://${pooler[1]}.supabase.co`;

    const direct = url.hostname.match(/^(?:db\.)?([a-z0-9]+)\.supabase\.co$/i);
    if (direct) return `https://${direct[1]}.supabase.co`;
  } catch (error) {
    /* la URL ya fue validada arriba */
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

/**
 * Devuelve el cliente de Supabase Auth. Se crea una sola vez y no persiste
 * sesiones en el servidor: la sesión de la tienda sigue viviendo en la cookie.
 */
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

/**
 * Cliente administrativo (service role / secret key) para scripts de servidor
 * como la carga de imágenes a Supabase Storage. Nunca se expone al navegador.
 */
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

/**
 * Construye la URL pública de un objeto dentro del bucket de Supabase Storage.
 */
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

/** Convierte un usuario de Supabase Auth al formato público de la tienda. */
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

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Ejecuta una consulta usando el pool.
 * No acepta el objeto de configuración de pg para evitar prepared statements
 * con nombre, que no son compatibles con el transaction pooler.
 * @param {string} text SQL con placeholders ($1, $2, …).
 * @param {Array} [params] Valores para los placeholders.
 */
function query(text, params) {
  if (typeof text !== 'string') {
    throw new TypeError('query() espera un string SQL; no uses prepared statements con nombre.');
  }
  return pool.query(text, params);
}

/**
 * Toma un cliente del pool. Úsalo sólo para trabajo puntual y libera siempre
 * el cliente. Para varias sentencias usa withTransaction().
 */
function getClient() {
  return pool.connect();
}

/**
 * Ejecuta una transacción completa sobre un mismo cliente.
 *
 * En transaction mode es indispensable que BEGIN/COMMIT y todas las consultas
 * viajen por la misma conexión. PgBouncer puede mover cada transacción a un
 * backend distinto, así que nunca dejes una transacción abierta entre awaits
 * de peticiones distintas.
 *
 * @param {(client: import('pg').PoolClient) => Promise<any>} callback
 * @param {{ readOnly?: boolean }} [options]
 */
async function withTransaction(callback, { readOnly = false } = {}) {
  if (typeof callback !== 'function') {
    throw new TypeError('withTransaction() espera una función.');
  }

  const client = await pool.connect();

  try {
    await client.query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN');

    // set_config(..., true) es LOCAL a la transacción: seguro en transaction
    // pooling porque no queda pegado al backend al terminar.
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

/**
 * Comprueba que la conexión con Supabase funciona.
 * @returns {Promise<{ ok: boolean, mode?: string, serverTime?: string, error?: string }>}
 */
async function testConnection() {
  try {
    const { rows } = await query('select now() as now');
    return { ok: true, mode: poolInfo.mode, serverTime: rows[0].now };
  } catch (error) {
    return { ok: false, mode: poolInfo.mode, error: error.message };
  }
}

/**
 * Cierra el pool (útil al apagar el servidor o en pruebas).
 */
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
