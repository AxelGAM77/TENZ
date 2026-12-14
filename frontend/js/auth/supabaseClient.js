/**
 * TENZ — Cliente de Supabase para el navegador.
 * La URL y la clave pública se leen de /js/config.js.
 */
(() => {
  'use strict';

  const config = window.TENZ_CONFIG || {};

  if (!window.supabase) {
    console.error('[TENZ] No se cargó @supabase/supabase-js.');
    return;
  }

  if (!config.supabaseUrl || !config.supabaseKey) {
    console.error('[TENZ] Falta supabaseUrl o supabaseKey en /js/config.js.');
    return;
  }

  window.supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
})();
