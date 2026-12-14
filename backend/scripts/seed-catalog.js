'use strict';

const { withTransaction, closePool } = require('../supabase');

const SIZE_RANGE = [24.5, 25, 25.5, 26, 26.5, 27, 27.5, 28, 28.5, 29, 29.5, 30];

function makeSizes(stockMap = {}, base = 5) {
  return SIZE_RANGE.map((size) => ({
    size,
    stock: Object.prototype.hasOwnProperty.call(stockMap, size) ? stockMap[size] : base,
  }));
}

const models = require('../models.json');

const PRODUCTS = [
  {
    id: 'nike-pegasus-42',
    category: 'Running',
    badge: 'Nuevo',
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
    id: 'nike-quest-7',
    category: 'Running',
    badge: 'Nuevo',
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
    id: 'nike-court-vision-low',
    category: 'Lifestyle',
    badge: 'Drop',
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
    id: 'tatum-5',
    category: 'Basketball',
    badge: 'Nuevo',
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
    id: 'jordan-heir-serie-2',
    category: 'Basketball',
    badge: 'Oferta',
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
    id: 'nike-v5-rnr',
    category: 'Lifestyle',
    badge: null,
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
    id: 'nike-winflo-12-gore-tex',
    category: 'Running',
    badge: 'Drop',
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
    id: 'nike-air-force-1-07',
    category: 'Lifestyle',
    badge: 'Oferta',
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
    id: 'nike-run-defy',
    category: 'Running',
    badge: null,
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
].map(product => {
  const model = models[product.id];
  return {
    ...product,
    name: model.name,
    price: model.salePrice ?? model.price,
    compareAt: model.salePrice ? model.price : null,
    colorway: model.colorway,
    description: model.description,
    story: '',
    specs: [{ label: 'Modelo', value: model.code }, { label: 'Categor?a', value: product.category }],
  };
});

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
      productId: 'nike-pegasus-42',
      name: models['nike-pegasus-42'].name,
      category: 'Running',
      colorway: models['nike-pegasus-42'].colorway,
      size: 27,
      qty: 1,
      priceCents: models['nike-pegasus-42'].price * 100,
    },
    {
      productId: 'nike-v5-rnr',
      name: models['nike-v5-rnr'].name,
      category: 'Lifestyle',
      colorway: models['nike-v5-rnr'].colorway,
      size: 26,
      qty: 1,
      priceCents: models['nike-v5-rnr'].price * 100,
    },
  ],
};

function skuFor(productId, size) {
  return `${productId.toUpperCase()}-${String(size).replace('.', '-')}`;
}

async function seed() {
  const result = await withTransaction(async (client) => {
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
