/**
 * TENZ — Siembra del catálogo en Supabase.
 *
 * Migra los 9 modelos que vivían en memoria a las tablas PostgreSQL:
 * products, product_variants y product_specs. No sube imágenes: los productos
 * quedan con `art_colors` y el arte SVG de respaldo hasta que se carguen fotos
 * en el bucket `tenz-media`.
 *
 * Es idempotente: se puede volver a ejecutar sin duplicar filas. No reinicia el
 * stock de las tallas existentes (sólo lo define al insertarlas por primera vez).
 *
 * Uso: node supabase/seed-catalog.js
 */

'use strict';

const { withTransaction, closePool } = require('../supabase');

const SIZE_RANGE = [24.5, 25, 25.5, 26, 26.5, 27, 27.5, 28, 28.5, 29, 29.5, 30];

function makeSizes(stockMap = {}, base = 5) {
  return SIZE_RANGE.map((size) => ({
    size,
    stock: Object.prototype.hasOwnProperty.call(stockMap, size) ? stockMap[size] : base,
  }));
}

const PRODUCTS = [
  {
    id: 'atlas-01',
    name: 'Atlas 01',
    category: 'Running',
    price: 2899,
    compareAt: null,
    badge: 'Nuevo',
    colorway: 'Volt / Obsidian',
    description:
      'El par con el que empezamos todo. Malla de ingeniería, refuerzos termosellados y una entresuela de espuma Reactiva que devuelve cada paso. Hecho para el asfalto de todos los días.',
    story:
      'Probamos 14 prototipos en el Circuito de la Ciudad y nos quedamos con el más ligero de todos. El Atlas 01 pesa 268 g y no escatima nada en soporte.',
    specs: [
      { label: 'Peso', value: '268 g' },
      { label: 'Drop', value: '8 mm' },
      { label: 'Upper', value: 'Malla técnica' },
      { label: 'Suela', value: 'Caucho con tracción en zigzag' },
      { label: 'Uso', value: 'Asfalto y daily runs' },
    ],
    colors: {
      upper: '#F8F9FA', upperDark: '#E9ECEF', midsole: '#FFFFFF',
      outsole: '#18181B', accent: '#FF4D00', lace: '#111315', lining: '#111315',
    },
    sizes: makeSizes({ 24.5: 2, 25: 4, 30: 0, 29.5: 1 }, 6),
    rating: 4.8,
    reviews: 126,
    featured: true,
    release: '2026-11-02',
  },
  {
    id: 'nebula-x',
    name: 'Nébula X',
    category: 'Running',
    price: 3199,
    compareAt: null,
    badge: 'Nuevo',
    colorway: 'Cobalt / Vapor',
    description:
      'Amortiguación máxima para días largos. La Nébula X combina una entresuela de doble densidad con un upper de punto que respira y se adapta sin apretar.',
    story:
      'Diseñada para el entrenamiento de fondo: más espuma, menos peso y un talón que se siente firme cuando el ritmo baja.',
    specs: [
      { label: 'Peso', value: '282 g' },
      { label: 'Drop', value: '10 mm' },
      { label: 'Upper', value: 'Punto de una pieza' },
      { label: 'Suela', value: 'Caucho continental' },
      { label: 'Uso', value: 'Fondo y recuperación' },
    ],
    colors: {
      upper: '#2563EB', upperDark: '#1D4ED8', midsole: '#F8F9FA',
      outsole: '#111315', accent: '#FF4D00', lace: '#F8F9FA', lining: '#111315',
    },
    sizes: makeSizes({ 25: 0, 28.5: 2, 29: 1 }, 5),
    rating: 4.7,
    reviews: 94,
    featured: true,
    release: '2026-10-21',
  },
  {
    id: 'rift-court',
    name: 'Rift Court',
    category: 'Lifestyle',
    price: 2499,
    compareAt: null,
    badge: 'Drop',
    colorway: 'Concrete / Ink',
    description:
      'Silueta baja de corte limpio, suela vulcanizada y piel sintética de grano fino. La Rift Court vive entre la cancha y la calle sin pedir permiso.',
    story:
      'Un homenaje a las canchas de barrio de los ochenta, reconstruido con materiales actuales y una horma más ancha.',
    specs: [
      { label: 'Peso', value: '310 g' },
      { label: 'Drop', value: '6 mm' },
      { label: 'Upper', value: 'Piel sintética suave' },
      { label: 'Suela', value: 'Vulcanizada' },
      { label: 'Uso', value: 'Calle y lifestyle' },
    ],
    colors: {
      upper: '#E9ECEF', upperDark: '#D4DADF', midsole: '#FFFFFF',
      outsole: '#18181B', accent: '#18181B', lace: '#F8F9FA', lining: '#111315',
    },
    sizes: makeSizes({ 26: 3, 26.5: 2, 27: 2, 27.5: 1 }, 4),
    rating: 4.6,
    reviews: 210,
    featured: true,
    release: '2026-09-18',
  },
  {
    id: 'kobalt-dunk',
    name: 'Kobalt Dunk',
    category: 'Basketball',
    price: 3499,
    compareAt: null,
    badge: 'Nuevo',
    colorway: 'Obsidian / Cobalt',
    description:
      'Soporte lateral para cortes agresivos. Refuerzo en el mediopié, cuello acolchado y una suela que agarra la duela desde la primera pisada.',
    story:
      'La probamos durante una temporada completa de torneo local. El veredicto: cero torceduras y un rebote más rápido en el primer paso.',
    specs: [
      { label: 'Peso', value: '348 g' },
      { label: 'Drop', value: '9 mm' },
      { label: 'Upper', value: 'Malla con refuerzo TPU' },
      { label: 'Suela', value: 'Herringbone de alta tracción' },
      { label: 'Uso', value: 'Indoor y outdoor' },
    ],
    colors: {
      upper: '#18181B', upperDark: '#111315', midsole: '#E9ECEF',
      outsole: '#18181B', accent: '#2563EB', lace: '#F8F9FA', lining: '#F8F9FA',
    },
    sizes: makeSizes({ 28: 2, 30: 0 }, 5),
    rating: 4.9,
    reviews: 63,
    featured: true,
    release: '2026-11-10',
  },
  {
    id: 'asfalto-mid',
    name: 'Asfalto Mid',
    category: 'Basketball',
    price: 2999,
    compareAt: 3599,
    badge: 'Oferta',
    colorway: 'Grafito / Volt',
    description:
      'Caña media, protección de tobillo y una entresuela que absorbe el impacto sin sentirse blanda. El equilibrio entre estabilidad y velocidad.',
    story:
      'Pensada para quienes juegan en concreto. La suela exterior tiene un compuesto más duro y un patrón más profundo que la versión de duela.',
    specs: [
      { label: 'Peso', value: '362 g' },
      { label: 'Drop', value: '9 mm' },
      { label: 'Upper', value: 'Malla + ante sintético' },
      { label: 'Suela', value: 'Caucho exterior' },
      { label: 'Uso', value: 'Outdoor' },
    ],
    colors: {
      upper: '#3B4248', upperDark: '#2A3035', midsole: '#E9ECEF',
      outsole: '#111315', accent: '#FF4D00', lace: '#F8F9FA', lining: '#111315',
    },
    sizes: makeSizes({ 25.5: 0, 26: 0, 29: 2 }, 4),
    rating: 4.5,
    reviews: 148,
    featured: false,
    release: '2026-08-09',
  },
  {
    id: 'lumen-90',
    name: 'Lumen 90',
    category: 'Lifestyle',
    price: 2199,
    compareAt: null,
    badge: null,
    colorway: 'Vapor / Cobalt',
    description:
      'Una silueta retro con proporciones nuevas. Perfil bajo, paneles de gamuza y el detalle cobalt que rompe el blanco sin gritar.',
    story:
      'Rescatamos la horma de un modelo de 1990 del archivo y la ajustamos para el pie actual: más espacio en la caja y una plantilla más gruesa.',
    specs: [
      { label: 'Peso', value: '298 g' },
      { label: 'Drop', value: '7 mm' },
      { label: 'Upper', value: 'Malla y gamuza' },
      { label: 'Suela', value: 'Caucho texturizado' },
      { label: 'Uso', value: 'Daily wear' },
    ],
    colors: {
      upper: '#F8F9FA', upperDark: '#E9ECEF', midsole: '#F1F3F5',
      outsole: '#64748B', accent: '#2563EB', lace: '#111315', lining: '#111315',
    },
    sizes: makeSizes({ 24.5: 3, 28: 6, 28.5: 6, 29: 5 }, 5),
    rating: 4.4,
    reviews: 88,
    featured: false,
    release: '2026-07-27',
  },
  {
    id: 'vector-trail',
    name: 'Vector Trail',
    category: 'Running',
    price: 3299,
    compareAt: null,
    badge: 'Drop',
    colorway: 'Slate / Volt',
    description:
      'Tracción agresiva para salir de la ciudad. Tacos profundos, protección en la puntera y un upper que seca rápido después de un charco inesperado.',
    story:
      'La subimos al Desierto de los Leones durante tres fines de semana. El resultado: un trail que también se siente cómodo en pavimento.',
    specs: [
      { label: 'Peso', value: '305 g' },
      { label: 'Drop', value: '7 mm' },
      { label: 'Upper', value: 'Ripstop técnico' },
      { label: 'Suela', value: 'Caucho con tacos de 4 mm' },
      { label: 'Uso', value: 'Trail y mixto' },
    ],
    colors: {
      upper: '#64748B', upperDark: '#4E5A68', midsole: '#E9ECEF',
      outsole: '#111315', accent: '#FF4D00', lace: '#F8F9FA', lining: '#111315',
    },
    sizes: makeSizes({ 30: 2, 29.5: 2 }, 5),
    rating: 4.7,
    reviews: 71,
    featured: false,
    release: '2026-10-05',
  },
  {
    id: 'pulsar-low',
    name: 'Pulsar Low',
    category: 'Lifestyle',
    price: 1999,
    compareAt: 2499,
    badge: 'Oferta',
    colorway: 'Volt / Obsidian',
    description:
      'Volt de punta a punta y una suela de perfil bajo para caminar todo el día. El par que levanta cualquier outfit neutro.',
    story:
      'Nuestra silueta más vendida vuelve con una suela más ligera y una plantilla acolchada que aguanta jornadas completas.',
    specs: [
      { label: 'Peso', value: '286 g' },
      { label: 'Drop', value: '6 mm' },
      { label: 'Upper', value: 'Lona reforzada' },
      { label: 'Suela', value: 'Caucho ligero' },
      { label: 'Uso', value: 'Daily wear' },
    ],
    colors: {
      upper: '#FF4D00', upperDark: '#D63F00', midsole: '#F8F9FA',
      outsole: '#18181B', accent: '#18181B', lace: '#111315', lining: '#111315',
    },
    sizes: makeSizes({ 25: 1, 25.5: 1, 26: 2, 26.5: 2, 27: 2, 27.5: 1 }, 3),
    rating: 4.3,
    reviews: 302,
    featured: false,
    release: '2026-06-14',
  },
  {
    id: 'ozone-02',
    name: 'Ozone 02',
    category: 'Running',
    price: 2699,
    compareAt: null,
    badge: null,
    colorway: 'Obsidian / Cobalt',
    description:
      'Ligera, ventilada y directa. La Ozone 02 es la segunda generación de nuestro daily trainer: misma pisada, menos gramos y más agilidad.',
    story:
      'Bajamos 18 g del modelo anterior sin tocar la geometría de la entresuela. La diferencia se siente en el kilómetro diez.',
    specs: [
      { label: 'Peso', value: '252 g' },
      { label: 'Drop', value: '8 mm' },
      { label: 'Upper', value: 'Malla abierta' },
      { label: 'Suela', value: 'Caucho en zonas de desgaste' },
      { label: 'Uso', value: 'Rodadas diarias' },
    ],
    colors: {
      upper: '#18181B', upperDark: '#0B0D0F', midsole: '#E9ECEF',
      outsole: '#18181B', accent: '#2563EB', lace: '#F8F9FA', lining: '#F8F9FA',
    },
    sizes: makeSizes({ 25.5: 2, 28: 1 }, 5),
    rating: 4.5,
    reviews: 57,
    featured: false,
    release: '2026-09-02',
  },
];

// Pedido histórico de la cuenta demo que antes vivía en memoria.
const DEMO_ORDER = {
  orderNumber: 'TZ-48210',
  createdAt: '2026-09-12T16:40:00.000Z',
  eta: '2026-09-17',
  status: 'delivered',
  paymentMethod: 'card',
  paymentStatus: 'paid',
  customer: {
    name: 'Alex Demo',
    email: 'demo@tenz.mx',
    phone: '3111234567',
    address: 'Av. México 123, Col. Centro',
    city: 'Tepic',
    state: 'Nayarit',
    zip: '63000',
    notes: '',
  },
  items: [
    {
      productId: 'atlas-01',
      name: 'Atlas 01',
      category: 'Running',
      colorway: 'Volt / Obsidian',
      size: 27,
      qty: 1,
      priceCents: 289900,
    },
    {
      productId: 'lumen-90',
      name: 'Lumen 90',
      category: 'Lifestyle',
      colorway: 'Vapor / Cobalt',
      size: 26,
      qty: 1,
      priceCents: 219900,
    },
  ],
};

function skuFor(productId, size) {
  return `${productId.toUpperCase()}-${String(size).replace('.', '-')}`;
}

async function seed() {
  const result = await withTransaction(async (client) => {
    // Paleta de respaldo para el SVG provisional mientras no haya fotos.
    await client.query(
      `alter table public.products
       add column if not exists art_colors jsonb not null default '{}'::jsonb`
    );

    const categories = await client.query('select id, name from public.categories');
    const badges = await client.query('select id, label from public.badges');
    const categoryByName = new Map(categories.rows.map((row) => [row.name, row.id]));
    const badgeByLabel = new Map(badges.rows.map((row) => [row.label, row.id]));

    let productsTouched = 0;
    let variantsTouched = 0;
    let specsTouched = 0;

    for (const product of PRODUCTS) {
      const categoryId = categoryByName.get(product.category);
      if (!categoryId) {
        throw new Error(`Falta la categoría "${product.category}" en public.categories.`);
      }

      const badgeId = product.badge ? badgeByLabel.get(product.badge) : null;
      if (product.badge && !badgeId) {
        throw new Error(`Falta el badge "${product.badge}" en public.badges.`);
      }

      await client.query(
        `insert into public.products (
           id, name, category_id, badge_id, colorway, description, story,
           price_cents, compare_at_price_cents, rating, review_count,
           featured, is_active, release_date, art_colors
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true, $13, $14::jsonb)
         on conflict (id) do update set
           name = excluded.name,
           category_id = excluded.category_id,
           badge_id = excluded.badge_id,
           colorway = excluded.colorway,
           description = excluded.description,
           story = excluded.story,
           price_cents = excluded.price_cents,
           compare_at_price_cents = excluded.compare_at_price_cents,
           rating = excluded.rating,
           review_count = excluded.review_count,
           featured = excluded.featured,
           is_active = true,
           release_date = excluded.release_date,
           art_colors = excluded.art_colors,
           updated_at = now()`,
        [
          product.id,
          product.name,
          categoryId,
          badgeId,
          product.colorway,
          product.description,
          product.story,
          Math.round(product.price * 100),
          product.compareAt == null ? null : Math.round(product.compareAt * 100),
          product.rating,
          product.reviews,
          product.featured,
          product.release,
          JSON.stringify(product.colors),
        ]
      );

      productsTouched += 1;

      for (const { size, stock } of product.sizes) {
        // No se resetea el stock si la talla ya existe: así una re-siembra no
        // deshace las ventas registradas por la tienda.
        await client.query(
          `insert into public.product_variants (product_id, size, stock, sku)
           values ($1, $2, $3, $4)
           on conflict (product_id, size) do update set
             sku = excluded.sku,
             updated_at = now()`,
          [product.id, size, stock, skuFor(product.id, size)]
        );
        variantsTouched += 1;
      }

      await client.query('delete from public.product_specs where product_id = $1', [
        product.id,
      ]);

      let position = 1;
      for (const spec of product.specs) {
        await client.query(
          `insert into public.product_specs (product_id, label, value, position)
           values ($1, $2, $3, $4)`,
          [product.id, spec.label, spec.value, position]
        );
        position += 1;
        specsTouched += 1;
      }
    }

    const subtotal = DEMO_ORDER.items.reduce(
      (total, item) => total + item.priceCents * item.qty,
      0
    );

    const demoOrder = await client.query(
      `insert into public.orders (
         order_number, user_id, status, payment_method, payment_status, currency,
         subtotal_cents, shipping_cents, total_cents,
         customer_name, customer_email, customer_phone,
         shipping_address, shipping_city, shipping_state, shipping_zip,
         notes, eta, created_at
       ) values (
         $1, null, $2, $3, $4, 'MXN',
         $5, 0, $5,
         $6, $7, $8,
         $9, $10, $11, $12,
         $13, $14, $15
       )
       on conflict (order_number) do update set
         status = excluded.status,
         payment_method = excluded.payment_method,
         payment_status = excluded.payment_status,
         subtotal_cents = excluded.subtotal_cents,
         shipping_cents = excluded.shipping_cents,
         total_cents = excluded.total_cents,
         customer_name = excluded.customer_name,
         customer_email = excluded.customer_email,
         customer_phone = excluded.customer_phone,
         shipping_address = excluded.shipping_address,
         shipping_city = excluded.shipping_city,
         shipping_state = excluded.shipping_state,
         shipping_zip = excluded.shipping_zip,
         notes = excluded.notes,
         eta = excluded.eta,
         updated_at = now()
       returning id`,
      [
        DEMO_ORDER.orderNumber,
        DEMO_ORDER.status,
        DEMO_ORDER.paymentMethod,
        DEMO_ORDER.paymentStatus,
        subtotal,
        DEMO_ORDER.customer.name,
        DEMO_ORDER.customer.email,
        DEMO_ORDER.customer.phone,
        DEMO_ORDER.customer.address,
        DEMO_ORDER.customer.city,
        DEMO_ORDER.customer.state,
        DEMO_ORDER.customer.zip,
        DEMO_ORDER.customer.notes,
        DEMO_ORDER.eta,
        DEMO_ORDER.createdAt,
      ]
    );

    if (demoOrder.rows[0]) {
      const orderId = demoOrder.rows[0].id;

      // Refresca las líneas del pedido demo para que una re-siembra no las
      // duplique ni deje datos viejos.
      await client.query('delete from public.order_items where order_id = $1', [
        orderId,
      ]);

      for (const item of DEMO_ORDER.items) {
        await client.query(
          `insert into public.order_items (
             order_id, product_id, product_name, category_name, colorway,
             size, sku, qty, unit_price_cents, line_total_cents
           ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            orderId,
            item.productId,
            item.name,
            item.category,
            item.colorway,
            item.size,
            skuFor(item.productId, item.size),
            item.qty,
            item.priceCents,
            item.priceCents * item.qty,
          ]
        );
      }
    }

    return {
      productsTouched,
      variantsTouched,
      specsTouched,
      demoOrderSynced: Boolean(demoOrder.rows[0]),
    };
  });

  console.log('[seed] catálogo migrado:', result);
}

seed()
  .catch((error) => {
    console.error('[seed] Error:', error.message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
