/**
 * TENZ — Configuración pública del frontend.
 *
 * Orden de resolución:
 *   1. Variables de entorno del build (`js/env.js`, generado por
 *      `scripts/build-config.mjs` en Vercel).
 *   2. En local (HTTP o file://) se usa el API en el puerto 3000 del mismo
 *      host donde se sirve la tienda. Así funciona con localhost, 0.0.0.0,
 *      una IP de la red local o Live Server, sin configurar nada.
 *   3. Último recurso: la URL de producción.
 *
 * Este archivo se sirve tal cual al navegador, así que SOLO puede contener
 * valores públicos: la URL del API y la clave "publishable"/anónima de
 * Supabase. Nunca agregues aquí la secret key, la cadena de conexión ni
 * contraseñas: usa variables de entorno del proyecto TENZ-APP en Vercel.
 */
(() => {
  'use strict';

  const ENV = window.TENZ_ENV || {};

  const host = window.location.hostname;
  const protocol = window.location.protocol;
  const isFile = protocol === 'file:';
  const isPlainHttp = protocol === 'http:';
  const isLoopback =
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]';

  /** API local: mismo host, puerto del backend (3000 por defecto). */
  function localApiUrl() {
    const port = Number(ENV.apiPort) || 3000;
    if (isLoopback || isFile) return `http://localhost:${port}`;
    return `${protocol}//${host}:${port}`;
  }

  const isDev = isFile || isPlainHttp;

  const apiUrl = String(
    ENV.apiUrl || (isDev ? localApiUrl() : 'https://tenz-api.vercel.app')
  ).replace(/\/+$/, '');

  window.TENZ_CONFIG = {
    apiUrl,
    supabaseUrl: ENV.supabaseUrl || 'https://rxmpsrqttqwtgwzsveee.supabase.co',
    supabaseKey: ENV.supabaseKey || 'sb_publishable_x7lK4VpavsO1PNrbxv4oWQ_jSOuBw63',
    source: ENV.apiUrl ? 'env' : isDev ? 'local' : 'default',
  };
})();
