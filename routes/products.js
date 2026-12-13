/**
 * TENZ — Rutas de productos
 * Endpoints de consulta del catálogo, detalle, imágenes, relacionados y arte SVG.
 */

'use strict';

const express = require('express');
const { MEDIA_BUCKET } = require('../supabase');
const { listProducts, getProduct, fallbackArtUrl } = require('../db');
const { httpError, cleanText, foldText } = require('../utils');

const router = express.Router();

/* -------------------------------------------------------------------------- */
/*  Arte SVG de los modelos                                                   */
/*  Cada vista se dibuja con los colores del colorway del producto.           */
/* -------------------------------------------------------------------------- */

function safeColor(value, fallback = '#18181B') {
  return /^#[0-9a-f]{6}$/i.test(String(value)) ? value : fallback;
}

function sneakerArt(product, view = 'lateral') {
  const c = product.colors || {};
  const upper = safeColor(c.upper, '#E9ECEF');
  const upperDark = safeColor(c.upperDark, '#D4DADF');
  const midsole = safeColor(c.midsole, '#FFFFFF');
  const outsole = safeColor(c.outsole, '#18181B');
  const accent = safeColor(c.accent, '#FF4D00');
  const lace = safeColor(c.lace, '#111315');
  const lining = safeColor(c.lining, '#111315');
  const ink = '#111315';

  const views = {
    lateral: `
      <ellipse cx="334" cy="360" rx="226" ry="12" fill="${ink}" opacity=".10"/>
      <path d="M99 317c-9 25 11 41 49 41h372c40 0 62-12 56-35l-6-12c-4-7-20-8-40-8H135c-20 0-32 4-36 14Z" fill="${outsole}"/>
      <g fill="${ink}" opacity=".20">
        <rect x="148" y="338" width="18" height="20" rx="4"/>
        <rect x="194" y="338" width="18" height="20" rx="4"/>
        <rect x="240" y="338" width="18" height="20" rx="4"/>
        <rect x="286" y="338" width="18" height="20" rx="4"/>
        <rect x="332" y="338" width="18" height="20" rx="4"/>
        <rect x="378" y="338" width="18" height="20" rx="4"/>
        <rect x="424" y="338" width="18" height="20" rx="4"/>
        <rect x="470" y="338" width="18" height="20" rx="4"/>
        <rect x="516" y="338" width="18" height="20" rx="4"/>
      </g>
      <path d="M108 301c-8 25 10 41 46 41h366c35 0 54-10 48-31-6-17-27-23-54-23H160c-26 0-48 3-52 13Z" fill="${midsole}"/>
      <path d="M124 315c6 14 26 18 48 18h340c24 0 39-6 37-16" fill="none" stroke="${accent}" stroke-width="9" stroke-linecap="round" opacity=".92"/>
      <path d="M156 291c0-46 12-84 44-104 32-20 66-16 92 0 34 22 68 36 110 48 44 12 90 28 126 50 10 6 12 6 12 6v2H156Z" fill="${upper}" stroke="${ink}" stroke-opacity=".12" stroke-width="2"/>
      <path d="M156 291c0-38 8-72 26-92l20 10c-14 30-20 56-20 82Z" fill="${upperDark}"/>
      <path d="M466 291c16-20 50-26 74-10 8 6 8 10-2 10H464Z" fill="${upperDark}" opacity=".92"/>
      <path d="M278 197c20-6 38 0 46 14l20 34-44-10c-12-14-20-26-22-38Z" fill="${upperDark}"/>
      <rect x="300" y="210" width="24" height="13" rx="2" transform="rotate(14 312 216)" fill="${accent}"/>
      <path d="M292 221c56 18 122 30 194 58l-8 16c-74-30-142-44-192-56Z" fill="${upperDark}"/>
      <g fill="${lace}">
        <g transform="rotate(16 314 235)"><rect x="291" y="230" width="46" height="10" rx="5"/></g>
        <g transform="rotate(16 351 243)"><rect x="328" y="238" width="46" height="10" rx="5"/></g>
        <g transform="rotate(16 388 251)"><rect x="365" y="246" width="46" height="10" rx="5"/></g>
        <g transform="rotate(16 425 259)"><rect x="402" y="254" width="46" height="10" rx="5"/></g>
        <g transform="rotate(16 460 267)"><rect x="437" y="262" width="46" height="10" rx="5"/></g>
      </g>
      <path d="M212 187c24-12 56-12 76 2 10 7 6 18-6 22-24 8-52 4-68-7-10-6-10-12-2-17Z" fill="${lining}"/>
      <path d="M212 187c24-12 56-12 76 2" fill="none" stroke="${upperDark}" stroke-width="9" stroke-linecap="round"/>
      <path d="M226 273 346 221l32 11-120 52Z" fill="${accent}"/>
      <path d="M246 287 366 235l16 7-120 51Z" fill="${accent}" opacity=".55"/>
      <rect x="196" y="180" width="30" height="11" rx="5.5" transform="rotate(-38 211 185)" fill="${accent}"/>
      <path d="M190 270c22-37 56-61 98-67" fill="none" stroke="${upperDark}" stroke-width="2" stroke-dasharray="5 6" opacity=".85"/>
      <path d="M474 280c18-10 42-12 60-2" fill="none" stroke="${ink}" stroke-opacity=".2" stroke-width="2" stroke-dasharray="4 5"/>
    `,
    top: `
      <ellipse cx="320" cy="356" rx="152" ry="10" fill="${ink}" opacity=".10"/>
      <path d="M320 44c78 0 128 60 132 144 4 84-38 142-132 148-94-6-136-64-132-148C192 104 242 44 320 44Z" fill="${outsole}"/>
      <path d="M320 58c70 0 116 54 120 132 4 76-34 128-120 134-86-6-124-58-120-134C204 112 250 58 320 58Z" fill="${midsole}"/>
      <path d="M320 84c58 0 100 44 104 112 4 62-30 106-104 112-74-6-108-50-104-112C220 128 262 84 320 84Z" fill="${upper}"/>
      <path d="M240 152c38-36 122-36 160 0-6 28-38 42-80 42s-74-14-80-42Z" fill="${upperDark}"/>
      <rect x="284" y="170" width="72" height="118" rx="34" fill="${upperDark}"/>
      <rect x="304" y="188" width="32" height="16" rx="3" fill="${accent}"/>
      <g fill="${lace}">
        <rect x="278" y="216" width="84" height="10" rx="5"/>
        <rect x="278" y="242" width="84" height="10" rx="5"/>
        <rect x="278" y="268" width="84" height="10" rx="5"/>
      </g>
      <path d="M246 288c32 26 116 26 148 0 4 18-6 26-74 30-68-4-78-12-74-30Z" fill="${upperDark}"/>
      <ellipse cx="320" cy="292" rx="40" ry="16" fill="${lining}"/>
      <ellipse cx="320" cy="292" rx="46" ry="21" fill="none" stroke="${upperDark}" stroke-width="6"/>
      <path d="M414 190c14 24 14 56 0 78l6 6c18-28 18-62 0-90Z" fill="${accent}"/>
      <path d="M226 190l-6 6c-16 26-16 60 0 86l6-6c-12-24-12-62 0-86Z" fill="${accent}" opacity=".55"/>
      <path d="M320 84c58 0 100 44 104 112 4 62-30 106-104 112-74-6-108-50-104-112C220 128 262 84 320 84Z" fill="none" stroke="${ink}" stroke-opacity=".14" stroke-width="2" stroke-dasharray="6 7"/>
    `,
    heel: `
      <ellipse cx="320" cy="356" rx="150" ry="10" fill="${ink}" opacity=".10"/>
      <path d="M212 318c-4 20 14 32 40 32h136c26 0 44-12 40-32l-4-12H216Z" fill="${outsole}"/>
      <path d="M216 300c-2 26 16 36 38 36h132c22 0 40-10 38-36-3-10-16-14-36-14H252c-20 0-33 4-36 14Z" fill="${midsole}"/>
      <path d="M236 316h168" stroke="${accent}" stroke-width="7" stroke-linecap="round" opacity=".9"/>
      <path d="M240 300c-4-78 4-126 26-142 26-18 82-18 108 0 22 16 30 64 26 142Z" fill="${upper}"/>
      <path d="M260 300c-2-68 4-112 18-130l14-4c-12 34-16 84-14 134Z" fill="${upperDark}"/>
      <path d="M380 300c2-68-4-112-18-130l-14-4c12 34 16 84 14 134Z" fill="${upperDark}"/>
      <path d="M256 170c24-20 104-20 128 0-8 14-34 22-64 22s-56-8-64-22Z" fill="${upperDark}"/>
      <rect x="296" y="132" width="48" height="28" rx="8" fill="${accent}"/>
      <rect x="312" y="142" width="16" height="8" rx="4" fill="${lining}"/>
      <path d="M246 238l6 2-2 40-6-2Zm142 0-6 2 2 40 6-2Z" fill="${accent}" opacity=".85"/>
      <path d="M240 300c-4-78 4-126 26-142 26-18 82-18 108 0 22 16 30 64 26 142" fill="none" stroke="${ink}" stroke-opacity=".14" stroke-width="2" stroke-dasharray="6 7"/>
    `,
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="640" height="400" role="img">${views[view] || views.lateral}</svg>`;
}

const SORTERS = {
  'price-asc': (a, b) => a.price - b.price,
  'price-desc': (a, b) => b.price - a.price,
  newest: (a, b) => String(b.release).localeCompare(String(a.release)),
  name: (a, b) => a.name.localeCompare(b.name, 'es'),
  featured: (a, b) => Number(b.featured) - Number(a.featured),
};

function isFlagEnabled(value) {
  return value === '1' || value === 'true';
}

function isFlagDisabled(value) {
  return value === '0' || value === 'false';
}

function toCompactProduct(product) {
  const { story, specs, colors, ...summary } = product;
  return summary;
}

/* -------------------------------------------------------------------------- */
/*  Endpoints de productos                                                    */
/* -------------------------------------------------------------------------- */

router.get('/', async (req, res, next) => {
  try {
    let items = [...(await listProducts())];
    const query = foldText(req.query.q, 80);

    if (query) {
      items = items.filter((product) =>
        foldText(
          `${product.name} ${product.colorway} ${product.category} ${product.description}`
        ).includes(query)
      );
    }

    if (req.query.category) {
      const category = foldText(req.query.category, 40);
      items = items.filter((product) => foldText(product.category) === category);
    }

    if (req.query.badge) {
      const badge = foldText(req.query.badge, 40);
      items = items.filter((product) => foldText(product.badge) === badge);
    }

    const size = Number(req.query.size);
    if (Number.isFinite(size) && size > 0) {
      items = items.filter((product) =>
        (product.sizes || []).some((entry) => entry.size === size && entry.stock > 0)
      );
    }

    const minPrice = Number(req.query.minPrice);
    if (Number.isFinite(minPrice) && minPrice > 0) {
      items = items.filter((product) => product.price >= minPrice);
    }

    const maxPrice = Number(req.query.maxPrice);
    if (Number.isFinite(maxPrice) && maxPrice > 0) {
      items = items.filter((product) => product.price <= maxPrice);
    }

    if (isFlagEnabled(req.query.inStock)) {
      items = items.filter((product) => product.totalStock > 0);
    }

    if (isFlagEnabled(req.query.featured)) {
      items = items.filter((product) => product.featured);
    }

    const sort = cleanText(req.query.sort, 20);
    items.sort(SORTERS[sort] || SORTERS.featured);

    const total = items.length;
    const limit = Number.parseInt(req.query.limit, 10);
    if (Number.isFinite(limit) && limit > 0) {
      items = items.slice(0, Math.min(limit, 50));
    }

    if (isFlagEnabled(req.query.compact) || isFlagDisabled(req.query.full)) {
      items = items.map(toCompactProduct);
    }

    res.json({ items, total });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/images', async (req, res, next) => {
  try {
    const product = await getProduct(req.params.id);
    if (!product) return next(httpError(404, 'No encontramos ese modelo.'));

    const images = Array.isArray(product.images) ? product.images : [];
    const primaryImage = images.find((image) => image.primary) || images[0] || null;
    const fallbackArt = product.fallbackArt || fallbackArtUrl(product.id);

    res.json({
      productId: product.id,
      bucket: MEDIA_BUCKET,
      primary: primaryImage ? primaryImage.url : fallbackArt,
      images,
      fallbackArt,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/related', async (req, res, next) => {
  try {
    const [product, all] = await Promise.all([
      getProduct(req.params.id),
      listProducts(),
    ]);
    if (!product) return next(httpError(404, 'No encontramos ese modelo.'));

    const parsedLimit = Number.parseInt(req.query.limit, 10);
    const limit = parsedLimit > 0 ? Math.min(parsedLimit, 8) : 4;
    const sameCategory = all.filter(
      (entry) => entry.id !== product.id && entry.category === product.category
    );
    const rest = all.filter(
      (entry) => entry.id !== product.id && entry.category !== product.category
    );

    res.json({
      items: [...sameCategory, ...rest].slice(0, limit),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/art.svg', async (req, res, next) => {
  try {
    const product = await getProduct(req.params.id);
    if (!product) return next(httpError(404, 'No encontramos ese modelo.'));

    const view = ['lateral', 'top', 'heel'].includes(req.query.view)
      ? req.query.view
      : 'lateral';
    res.type('image/svg+xml');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(sneakerArt(product, view));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const product = await getProduct(req.params.id);
    if (!product) return next(httpError(404, 'No encontramos ese modelo.'));
    res.json({ product });
  } catch (error) {
    next(error);
  }
});

router.sneakerArt = sneakerArt;

module.exports = router;
