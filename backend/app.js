/**
 * TENZ — Backend (API)
 * Tienda de tenis. Servidor Express que expone la API de catálogo,
 * carrito, autenticación, pedidos y el arte SVG de cada modelo.
 *
 * Este proyecto se despliega como una sola función de Vercel:
 * `module.exports = app`. Localmente sigue funcionando con `node app.js`.
 *
 * Puerto local: process.env.PORT || 3000
 */

'use strict';

const express = require('express');
const {
  MEDIA_BUCKET,
  supabaseUrl,
  getSupabaseAuth,
  isSupabaseAuthConfigured,
  publicAuthUser,
  testConnection,
  closePool,
  poolInfo,
} = require('./supabase');
const {
  getSettings,
  getStates,
  listProducts,
  countProducts,
  listCategories,
  listBadges,
  imageUrl,
  cartDetails,
  addCartItem,
  updateCartItem,
  removeCartItem,
  listOrders,
  createOrder,
} = require('./db');
const {
  DEMO_EMAIL,
  publicUser,
  isDemoAuthConfigured,
  demoLogin,
  signDemoToken,
  identityMiddleware,
} = require('./auth');
const productsRouter = require('./routes/products');
const { httpError, cleanText } = require('./utils');

const app = express();
const PORT = process.env.PORT || 3000;


app.disable('x-powered-by');

/* -------------------------------------------------------------------------- */
/*  Utilidades                                                                */
/* -------------------------------------------------------------------------- */

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || ''));
}

function sessionPayload(session) {
  if (!session) return null;
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    token_type: session.token_type || 'bearer',
    expires_at: session.expires_at,
  };
}

/* -------------------------------------------------------------------------- */
/*  CORS                                                                      */
/*  El frontend vive en otro dominio (TENZ-APP), por eso se usa una lista     */
/*  blanca explícita. No se usan cookies: la identidad viaja en el header      */
/*  Authorization (y el invitado en X-Guest-Token).                            */
/* -------------------------------------------------------------------------- */

const DEFAULT_ALLOWED_ORIGINS = ['https://tenz-app-zeta.vercel.app','http://localhost:3000'];
// Localhost, 0.0.0.0 y redes privadas: el frontend de desarrollo puede
// servirse desde cualquier puerto e incluso desde otra máquina (celular).
const LOCAL_ORIGIN = new RegExp(
  '^https?://(' +
    'localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\]|::1|' +
    '10(?:\\.\\d{1,3}){3}|' +
    '192\\.168(?:\\.\\d{1,3}){2}|' +
    '172\\.(?:1[6-9]|2\\d|3[01])(?:\\.\\d{1,3}){2}' +
    ')(?::\\d+)?$',
  'i'
);

function envAllowedOrigins() {
  const fromEnv = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return fromEnv.length ? fromEnv : DEFAULT_ALLOWED_ORIGINS;
}

const allowedOrigins = envAllowedOrigins();
const allowedOriginRegex = String(process.env.CORS_ORIGINS_REGEX || '').trim();

function isOriginAllowed(origin) {
  const value = String(origin || '').replace(/\/+$/, '');
  if (!value) return false;
  if (allowedOrigins.includes(value)) return true;
  if (LOCAL_ORIGIN.test(value)) return true;

  if (allowedOriginRegex) {
    try {
      return new RegExp(allowedOriginRegex).test(value);
    } catch (error) {
      console.warn('[TENZ] CORS_ORIGINS_REGEX no es una expresión válida.');
    }
  }

  return false;
}

app.use((req, res, next) => {
  const origin = req.headers.origin;

  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (origin) {
    res.setHeader('Vary', 'Origin');
  }
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);

    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    );

    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Guest-Token, apikey'
    );
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-Guest-Token'
    );
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') {
    if (!origin || !isOriginAllowed(origin)) {
      return res.status(403).end();
    }

    return res.status(204).end();
  }

  next();
});

/* -------------------------------------------------------------------------- */
/*  Middleware y API: catálogo                                                */
/* -------------------------------------------------------------------------- */

app.use(express.json({ limit: '64kb' }));
app.use(identityMiddleware);

app.use('/api/products', productsRouter);

app.get('/api/meta', async (req, res, next) => {
  try {
    const [items, categories, badges, states, settings] = await Promise.all([
      listProducts(),
      listCategories(),
      listBadges(),
      getStates(),
      getSettings(),
    ]);

    const prices = items.map((product) => product.price);
    const sizes = new Map();

    for (const product of items) {
      for (const entry of product.sizes) {
        if (entry.stock <= 0) continue;
        sizes.set(entry.size, (sizes.get(entry.size) || 0) + 1);
      }
    }

    res.json({
      categories: categories.map((category) => ({
        name: category.name,
        count: items.filter((product) => product.category === category.name).length,
        image: items.find(item => item.category === category.name && item.images.length)?.art
          || imageUrl(category.image_path),
      })),
      sizes: [...sizes.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([size, count]) => ({ size, count })),
      badges: badges.map((badge) => ({
        name: badge.label,
        count: items.filter((product) => product.badge === badge.label).length,
      })),
      price: {
        min: prices.length ? Math.min(...prices) : 0,
        max: prices.length ? Math.max(...prices) : 0,
      },
      states,
      total: items.length,
      freeShippingFrom: settings.freeShippingFrom,
      currency: settings.currency,
      media: {
        bucket: MEDIA_BUCKET,
        publicBaseUrl: supabaseUrl
          ? `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(MEDIA_BUCKET)}`
          : null,
      },
    });
  } catch (error) {
    next(error);
  }
});

/* -------------------------------------------------------------------------- */
/*  API: carrito                                                              */
/* -------------------------------------------------------------------------- */

app.get('/api/cart', async (req, res, next) => {
  try {
    res.json(await cartDetails(req.session));
  } catch (error) {
    next(error);
  }
});

app.post('/api/cart', async (req, res, next) => {
  try {
    const body = req.body || {};
    const cart = await addCartItem(req.session, {
      productId: body.productId,
      size: body.size,
      qty: body.qty,
    });
    res.status(201).json(cart);
  } catch (error) {
    next(error);
  }
});

app.patch('/api/cart/:itemId', async (req, res, next) => {
  try {
    const cart = await updateCartItem(
      req.session,
      req.params.itemId,
      req.body && req.body.qty
    );
    res.json(cart);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/cart/:itemId', async (req, res, next) => {
  try {
    res.json(await removeCartItem(req.session, req.params.itemId));
  } catch (error) {
    next(error);
  }
});

/* -------------------------------------------------------------------------- */
/*  API: autenticación                                                        */
/* -------------------------------------------------------------------------- */

/** Traduce los errores de Supabase Auth a mensajes de la tienda. */
function supabaseAuthError(error) {
  const code = String((error && error.code) || '');
  const message = String((error && error.message) || '');

  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return httpError(401, 'Correo o contraseña incorrectos.');
  }
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message)) {
    return httpError(403, 'Confirma tu correo antes de entrar.');
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    /already registered|has already been registered/i.test(message)
  ) {
    return httpError(409, 'Ya existe una cuenta con ese correo.');
  }
  if (code === 'weak_password' || /password should be at least/i.test(message)) {
    return httpError(400, 'La contraseña necesita al menos 8 caracteres.');
  }
  if (code === 'email_address_invalid' || /email address .* is invalid/i.test(message)) {
    return httpError(400, 'Ese correo no parece válido.');
  }
  if (code === 'email_provider_disabled' || code === 'validation_failed') {
    return httpError(400, 'Revisa los datos de la cuenta e intenta de nuevo.');
  }
  if (code === 'over_email_send_rate_limit') {
    console.warn(`[TENZ] Supabase Auth rate limit (${code}): ${message}`);
    return httpError(
      429,
      'Supabase alcanzó el límite de correos de confirmación. Espera unos minutos o configura un SMTP propio.'
    );
  }
  if (code === 'over_request_rate_limit' || /rate limit|too many/i.test(message)) {
    console.warn(`[TENZ] Supabase Auth rate limit (${code}): ${message}`);
    return httpError(429, 'Demasiados intentos. Espera un momento e intenta de nuevo.');
  }
  if (code === 'signup_disabled') {
    return httpError(403, 'El registro está deshabilitado en Supabase.');
  }

  console.warn(`[TENZ] Supabase Auth (${code || 'sin código'}): ${message}`);
  return httpError(502, 'No pudimos conectar con Supabase Auth. Intenta de nuevo.');
}

app.post('/api/auth/register', async (req, res, next) => {
  const name = cleanText(req.body && req.body.name, 60);
  const email = cleanText(req.body && req.body.email, 120).toLowerCase();
  const password = String((req.body && req.body.password) || '');

  if (name.length < 2) return next(httpError(400, 'Escribe tu nombre completo.'));
  if (!isEmail(email)) return next(httpError(400, 'Ese correo no parece válido.'));
  if (password.length < 8) {
    return next(httpError(400, 'La contraseña necesita al menos 8 caracteres.'));
  }
  if (email === DEMO_EMAIL) {
    return next(httpError(409, 'Ya existe una cuenta con ese correo.'));
  }

  let supabase;
  try {
    supabase = getSupabaseAuth();
  } catch (error) {
    return next(error);
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } },
    });

    if (error) return next(supabaseAuthError(error));
    if (!data.user) return next(httpError(502, 'Supabase no devolvió el usuario creado.'));

    // Supabase oculta los correos ya registrados devolviendo un usuario sin identidades.
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return next(httpError(409, 'Ya existe una cuenta con ese correo.'));
    }

    const user = publicAuthUser(data.user);

    if (!data.session) {
      return res.status(201).json({
        user,
        session: null,
        requiresConfirmation: true,
        message: 'Te enviamos un correo para confirmar tu cuenta antes de entrar.',
      });
    }

    res.status(201).json({ user, session: sessionPayload(data.session) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  const email = cleanText(req.body && req.body.email, 120).toLowerCase();
  const password = String((req.body && req.body.password) || '');

  if (!isEmail(email) || !password) {
    return next(httpError(401, 'Correo o contraseña incorrectos.'));
  }

  // Cuenta demo local: no existe en Supabase, se autentica con token firmado.
  if (email === DEMO_EMAIL) {
    const demo = demoLogin(email, password);
    if (!demo) return next(httpError(401, 'Correo o contraseña incorrectos.'));

    try {
      const token = signDemoToken(demo);
      return res.json({ user: publicUser(demo), token, tokenType: 'demo' });
    } catch (error) {
      return next(error);
    }
  }

  let supabase;
  try {
    supabase = getSupabaseAuth();
  } catch (error) {
    return next(error);
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) return next(supabaseAuthError(error));
    if (!data.user) return next(httpError(502, 'Supabase no devolvió el usuario autenticado.'));

    res.json({
      user: publicAuthUser(data.user),
      session: sessionPayload(data.session),
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/logout', (req, res) => {
  // Sin sesión en el servidor: el cliente borra su token de Supabase (o el demo).
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: publicUser(req.session && req.session.authUser) });
});

/* -------------------------------------------------------------------------- */
/*  API: pedidos                                                              */
/* -------------------------------------------------------------------------- */

app.get('/api/orders', async (req, res, next) => {
  try {
    const user = req.session && req.session.authUser;
    if (!user) return next(httpError(401, 'Inicia sesión para ver tus pedidos.'));
    res.json({ orders: await listOrders(user) });
  } catch (error) {
    next(error);
  }
});

app.post('/api/orders', async (req, res, next) => {
  try {
    const body = req.body || {};
    const customer = {
      name: cleanText(body.name, 80),
      email: cleanText(body.email, 120).toLowerCase(),
      phone: cleanText(body.phone, 30),
      address: cleanText(body.address, 160),
      city: cleanText(body.city, 80),
      state: cleanText(body.state, 60),
      zip: cleanText(body.zip, 10),
      notes: cleanText(body.notes, 240),
    };
    const payment = cleanText(body.payment, 20);

    if (customer.name.length < 3) {
      return next(httpError(400, 'Escribe el nombre de quien recibe.'));
    }
    if (!isEmail(customer.email)) {
      return next(httpError(400, 'Revisa el correo de contacto.'));
    }
    if (!/^[\d\s()+-]{10,20}$/.test(customer.phone)) {
      return next(httpError(400, 'Escribe un teléfono de 10 dígitos.'));
    }
    if (customer.address.length < 6) {
      return next(httpError(400, 'Escribe la dirección de envío.'));
    }
    if (customer.city.length < 2) return next(httpError(400, 'Escribe la ciudad.'));

    const states = await getStates();
    if (!states.includes(customer.state)) {
      return next(httpError(400, 'Selecciona un estado.'));
    }

    if (!/^\d{5}$/.test(customer.zip)) {
      return next(httpError(400, 'El código postal debe tener 5 dígitos.'));
    }
    if (!['card', 'cash'].includes(payment)) {
      return next(httpError(400, 'Selecciona una forma de pago.'));
    }
    if (body.terms !== true) {
      return next(httpError(400, 'Acepta los términos para continuar.'));
    }

    const order = await createOrder(req.session, customer, payment);
    res.status(201).json({ order });
  } catch (error) {
    next(error);
  }
});

/* -------------------------------------------------------------------------- */
/*  API: salud                                                                */
/* -------------------------------------------------------------------------- */

app.get('/api/health', async (req, res, next) => {
  try {
    res.json({
      ok: true,
      products: await countProducts(),
      uptime: process.uptime(),
      auth: isSupabaseAuthConfigured(),
      demoAuth: isDemoAuthConfigured(),
    });
  } catch (error) {
    next(error);
  }
});

/* -------------------------------------------------------------------------- */
/*  Manejo de 404 y errores                                                   */
/* -------------------------------------------------------------------------- */

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Ese recurso no existe.' });
});

app.use((req, res) => {
  res.status(404).type('text/plain').send('404 — Página no encontrada.');
});

app.use((err, req, res, next) => {
  const parseError = err.type === 'entity.parse.failed';
  const status = parseError ? 400 : Number(err.status) || 500;
  const message =
    status >= 500 && !err.expose
      ? 'Algo falló en el servidor. Intenta de nuevo.'
      : parseError
        ? 'El cuerpo de la petición no es JSON válido.'
        : err.message;

  if (status >= 500) console.error('[TENZ]', err);

  res.status(status).json({ error: message });
});

/* -------------------------------------------------------------------------- */
/*  Desarrollo local                                                          */
/*  En Vercel la app se exporta y la plataforma maneja las peticiones.        */
/* -------------------------------------------------------------------------- */

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`TENZ API lista en http://localhost:${PORT}`);
    console.log('Cuenta demo: demo@tenz.mx / tenz1234');
    console.log(
      `[TENZ] PostgreSQL Supabase: ${poolInfo.mode} · ${poolInfo.host}:${poolInfo.port} · pool ${poolInfo.max}`
    );

    testConnection().then((result) => {
      if (result.ok) {
        console.log(`[TENZ] Conexión PostgreSQL OK (${result.mode}) a las ${result.serverTime}`);
      } else {
        console.warn(`[TENZ] No se pudo conectar a PostgreSQL: ${result.error}`);
      }
    });

    if (!isSupabaseAuthConfigured()) {
      console.warn(
        '[TENZ] Supabase Auth sin configurar: agrega SUPABASE_PUBLISHABLE_KEY al .env.'
      );
    }
    if (!isDemoAuthConfigured()) {
      console.warn('[TENZ] Cuenta demo deshabilitada: falta AUTH_SECRET en el .env.');
    }
  });

  let shuttingDown = false;

  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`[TENZ] Cerrando servidor (${signal})…`);

    const forceExit = setTimeout(() => {
      console.error('[TENZ] Cierre forzado.');
      process.exit(1);
    }, 10_000);

    server.close(async () => {
      try {
        await closePool();
      } catch (error) {
        console.error('[TENZ] Error al cerrar el pool:', error.message);
      } finally {
        clearTimeout(forceExit);
        process.exit(0);
      }
    });

    // Cierra conexiones keep-alive inactivas para que server.close() no espere.
    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections();
    }
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = app;
