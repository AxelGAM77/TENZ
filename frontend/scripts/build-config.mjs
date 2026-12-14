#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const TARGET = path.join(ROOT, 'js', 'env.js');

function parseEnvFile(file) {
  const values = {};
  let text;

  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    console.warn(`[TENZ] No se pudo leer ${file}: ${error.message}`);
    return values;
  }

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }

  return values;
}

const args = process.argv.slice(2);
const localMode = args.includes('--local');
const envFileIndex = args.indexOf('--env-file');
const portIndex = args.indexOf('--port');
const LOCAL_PORT = portIndex !== -1 ? Number(args[portIndex + 1]) || 3000 : 3000;

let fileValues = {};
if (envFileIndex !== -1 && args[envFileIndex + 1]) {
  fileValues = parseEnvFile(path.resolve(ROOT, args[envFileIndex + 1]));
}

function pick(...names) {
  for (const name of names) {
    const fromProcess = process.env[name];
    if (fromProcess && String(fromProcess).trim()) return String(fromProcess).trim();
    const fromFile = fileValues[name];
    if (fromFile && String(fromFile).trim()) return String(fromFile).trim();
  }
  return '';
}

const env = localMode
  ? { apiUrl: '', supabaseUrl: '', supabaseKey: '' }
  : {
      apiUrl: pick('TENZ_API_URL'),
      supabaseUrl: pick('TENZ_SUPABASE_URL', 'SUPABASE_URL'),
      supabaseKey: pick('TENZ_SUPABASE_KEY', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY'),
    };

const problems = [];

if (env.supabaseKey && /^(sb_secret_|service_role)/i.test(env.supabaseKey)) {
  problems.push(
    'TENZ_SUPABASE_KEY parece una clave SECRETA. Usa la publishable/anon: el frontend es público.'
  );
}

for (const [name, value] of Object.entries(env)) {
  if (!value) continue;
  if (!/^https?:\/\//i.test(value) && name !== 'supabaseKey') {
    problems.push(`${name} debe empezar por http:// o https:// (valor: ${value}).`);
  }
}

if (env.apiUrl) env.apiUrl = env.apiUrl.replace(/\/+$/, '');
if (env.supabaseUrl) env.supabaseUrl = env.supabaseUrl.replace(/\/+$/, '');

if (problems.length) {
  console.error('[TENZ] Configuración inválida:\n - ' + problems.join('\n - '));
  process.exit(1);
}

const LOCAL_CONTENT =
  "window.TENZ_ENV = { apiUrl: '', supabaseUrl: '', supabaseKey: '' };\n";

const localPortContent =
  `window.TENZ_ENV = { apiUrl: '', supabaseUrl: '', supabaseKey: '', apiPort: ${LOCAL_PORT} };\n`;

const content = localMode
  ? LOCAL_PORT === 3000
    ? LOCAL_CONTENT
    : localPortContent
  : `window.TENZ_ENV = ${JSON.stringify(env, null, 2)};
`;

writeFileSync(TARGET, content, 'utf8');

const resumen = {
  apiUrl: env.apiUrl || `(local: puerto ${LOCAL_PORT})`,
  supabase: env.supabaseUrl ? `${env.supabaseUrl}` : '(valor por defecto)',
  clave: env.supabaseKey ? 'configurada' : '(valor por defecto)',
};
console.log('[TENZ] js/env.js generado:', resumen);
