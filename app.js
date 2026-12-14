/**
 * TENZ — Backend
 * Tienda de tenis. Servidor Express que expone la API de catálogo,
 * carrito, autenticación, pedidos y el arte SVG de cada modelo.
 *
 * Ejecutar con: npm start  (o node app.js)
 * Puerto: process.env.PORT || 3000
 */

'use strict';

const express = require('express');
const path = require('path');
const crypto = require('crypto');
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
const productsRouter = require('./routes/products');
const { httpError, cleanText } = require('./utils');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const CSS_DIR = path.join(ROOT, 'css');
const IMAGES_DIR = path.join(ROOT, 'Imagenes');
const SCRIPTS_DIR = path.join(ROOT, 'scripts');

app.disable('x-powered-by');

/* -------------------------------------------------------------------------- */
/*  Utilidades                                                                */
/* -------------------------------------------------------------------------- */

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || ''));
}

function readCookies(header = '') {
  return String(header)
    .split(';')
    .reduce((cookies, chunk) => {
      const index = chunk.indexOf('=');
      if (index > 0) {
        cookies[chunk.slice(0, index).trim()] = decodeURIComponent(chunk.slice(index + 1).trim());
      }
      return cookies;
    }, {});
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, hash) {
  try {
    const candidate = crypto.scryptSync(String(password), salt, 64);
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), candidate);
  } catch {
    return false;
  }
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

/* -------------------------------------------------------------------------- */
/*  Sesiones                                                                  */
/*  Las sesiones guardan sólo la cookie y el usuario autenticado.             */
/* -------------------------------------------------------------------------- */

const sessions = new Map();
const users = [];

function createSession() {
  const id = crypto.randomBytes(16).toString('hex');
  const session = { id, userId: null, createdAt: Date.now() };
  sessions.set(id, session);
  return session;
}

/** Middleware: recupera o crea la sesión a partir de la cookie tenz_sid. */
function sessionMiddleware(req, res, next) {
  const sid = readCookies(req.headers.cookie).tenz_sid;
  let session = sid && /^[a-f0-9]{32}$/.test(sid) ? sessions.get(sid) : null;

  if (!session) {
    session = createSession();
    res.cookie('tenz_sid', session.id, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 30,
    });
  }

  req.session = session;
  next();
}

function currentUser(req) {
  // Usuarios autenticados con Supabase Auth.
  if (req.session.authUser) return req.session.authUser;

  // Cuenta demo local que mantiene la tienda sin configuración externa.
  if (!req.session.userId) return null;
  return users.find((user) => user.id === req.session.userId) || null;
}

/* -------------------------------------------------------------------------- */
/*  Middleware y recursos estáticos                                           */
/* -------------------------------------------------------------------------- */

app.use(express.json({ limit: '64kb' }));
app.use(sessionMiddleware);
app.use('/css', express.static(CSS_DIR, { maxAge: '1h' }));
app.use('/js', express.static(PUBLIC_DIR, { maxAge: '1h' }));
app.use('/Imagenes', express.static(IMAGES_DIR));
app.use('/scripts', express.static(SCRIPTS_DIR));

app.get('/favicon.svg', (req, res) => {
  res.type('image/svg+xml').send(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#111315"/><path d="M14 16h36v10H39v22H25V26H14Z" fill="#FF4D00"/></svg>'
  );
});

/* -------------------------------------------------------------------------- */
/*  API: catálogo                                                             */
/* -------------------------------------------------------------------------- */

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
  if (users.some((user) => user.email === email)) {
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
        requiresConfirmation: true,
        message: 'Te enviamos un correo para confirmar tu cuenta antes de entrar.',
      });
    }

    req.session.authUser = user;
    res.status(201).json({ user });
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

  // La cuenta demo sigue siendo local para que el proyecto funcione sin
  // credenciales de Supabase. El resto de cuentas se validan en Supabase Auth.
  const demoUser = users.find((entry) => entry.email === email);
  if (demoUser) {
    if (!verifyPassword(password, demoUser.salt, demoUser.hash)) {
      return next(httpError(401, 'Correo o contraseña incorrectos.'));
    }
    req.session.userId = demoUser.id;
    return res.json({ user: publicUser(demoUser) });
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

    req.session.authUser = publicAuthUser(data.user);
    res.json({ user: req.session.authUser });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/logout', (req, res) => {
  req.session.userId = null;
  req.session.authUser = null;
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: publicUser(currentUser(req)) });
});

/* -------------------------------------------------------------------------- */
/*  API: pedidos                                                              */
/* -------------------------------------------------------------------------- */

app.get('/api/orders', async (req, res, next) => {
  try {
    const user = currentUser(req);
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
    res.json({ ok: true, products: await countProducts(), uptime: process.uptime() });
  } catch (error) {
    next(error);
  }
});

/* -------------------------------------------------------------------------- */
/*  Páginas HTML                                                              */
/* -------------------------------------------------------------------------- */

const PAGES = {
  '/': 'login.html',
  '/index.html': 'index.html',
  '/login': 'login.html',
  '/login.html': 'login.html',

  '/Registro.html': 'Registro.html',
  '/Solicitud.html': 'Solicitud.html',
  '/Restablecer.html': 'Restablecer.html',

  '/catalog': 'catalog.html',
  '/catalog.html': 'catalog.html',
  '/product': 'product.html',
  '/product.html': 'product.html',
  '/cart': 'cart.html',
  '/cart.html': 'cart.html',
};

for (const [route, file] of Object.entries(PAGES)) {
  app.get(route, (req, res) => res.sendFile(path.join(ROOT, file)));
}

/* -------------------------------------------------------------------------- */
/*  Datos de demostración                                                     */
/* -------------------------------------------------------------------------- */

(function seedDemo() {
  const { salt, hash } = hashPassword('tenz1234');
  const demoUser = {
    id: 'usr_demo_001',
    name: 'Alex Demo',
    email: 'demo@tenz.mx',
    salt,
    hash,
    createdAt: '2026-09-01T18:00:00.000Z',
  };
  users.push(demoUser);
})();

/* -------------------------------------------------------------------------- */
/*  Manejo de 404 y errores                                                   */
/* -------------------------------------------------------------------------- */

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Ese recurso no existe.' });
});

app.use((req, res) => {
  res.status(404).type('text/plain').send('404 — Página no encontrada. Vuelve a /');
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

  if (req.path.startsWith('/api')) {
    return res.status(status).json({ error: message });
  }
  res.status(status).type('text/plain').send(message);
});

const server = app.listen(PORT, () => {
  console.log(`TENZ listo en http://localhost:${PORT}`);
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
      '[TENZ] Supabase Auth sin configurar: agrega SUPABASE_ANON_KEY al .env para habilitar login y registro reales.'
    );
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

