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
