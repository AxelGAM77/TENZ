/**
 * TENZ — Acceso a datos
 * Consultas PostgreSQL para catálogo, carrito y pedidos.
 * Todo pasa por el pool de `supabase.js` (transaction pooler).
 */

'use strict';

const { query, withTransaction, MEDIA_BUCKET, storagePublicUrl } = require('./supabase');

const DEFAULT_SETTINGS = {
  currency: 'MXN',
  freeShippingFromCents: 250000,
  shippingCostCents: 14900,
  maxQtyPerItem: 10,
};

const ORDER_STATUS_LABELS = {
  pending: 'En preparación',
  preparing: 'En preparación',
  shipped: 'En camino',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(value || '')
  );
}

/** Convierte centavos enteros a pesos. */
function money(cents) {
  return Math.round(Number(cents) || 0) / 100;
}

function exec(text, params, client) {
  return client ? client.query(text, params) : query(text, params);
}

/**
 * URL de la imagen principal. Si el producto todavía no tiene una foto en
 * Storage se usa el arte SVG de respaldo.
 */
const models = require('./models.json');

function photo(model, index = 0) {
  return `/js/shoes/${model.code}-${index}.webp`;
}

function imageUrl(storagePath) {
  if (storagePath?.startsWith('/js/shoes/')) return storagePath;
  return storagePublicUrl(storagePath, MEDIA_BUCKET);
}

function fallbackArtUrl(productId, view = 'lateral') {
  const base = `/api/products/${encodeURIComponent(productId)}/art.svg`;
  return view && view !== 'lateral' ? `${base}?view=${encodeURIComponent(view)}` : base;
}

function artUrl(productId, storagePath) {
  return imageUrl(storagePath) || fallbackArtUrl(productId);
}

function paymentLabel(method) {
  return method === 'cash' ? 'Pago contra entrega' : 'Tarjeta (demo)';
}

/* -------------------------------------------------------------------------- */
/*  Configuración de la tienda                                                */
/* -------------------------------------------------------------------------- */

async function getSettings(client) {
  const { rows } = await exec(
    `select currency, free_shipping_from_cents, shipping_cost_cents, max_qty_per_item
     from public.store_settings
     where id = true`,
    [],
    client
  );

  const row = rows[0];
  if (!row) return { ...DEFAULT_SETTINGS };

  return {
    currency: row.currency,
    freeShippingFrom: money(row.free_shipping_from_cents),
    shippingCost: money(row.shipping_cost_cents),
    freeShippingFromCents: Number(row.free_shipping_from_cents),
    shippingCostCents: Number(row.shipping_cost_cents),
    maxQtyPerItem: Number(row.max_qty_per_item),
  };
}

async function getStates(client) {
  const { rows } = await exec(
    'select name from public.states order by position, name',
    [],
    client
  );
  return rows.map((row) => row.name);
}

/* -------------------------------------------------------------------------- */
/*  Catálogo                                                                  */
/* -------------------------------------------------------------------------- */

const PRODUCT_COLUMNS = `
  p.id,
  p.name,
  c.name as category,
  b.label as badge,
  p.colorway,
  p.description,
  p.story,
  p.price_cents,
  p.compare_at_price_cents,
  p.rating,
  p.review_count,
  p.featured,
  to_char(p.release_date, 'YYYY-MM-DD') as release,
  p.art_colors,
  coalesce(
    (
      select json_agg(
        json_build_object('label', ps.label, 'value', ps.value)
        order by ps.position, ps.label
      )
      from public.product_specs ps
      where ps.product_id = p.id
    ),
    '[]'::json
  ) as specs,
  coalesce(
    (
      select json_agg(
        json_build_object('size', v.size, 'stock', v.stock)
        order by v.size
      )
      from public.product_variants v
      where v.product_id = p.id
    ),
    '[]'::json
  ) as sizes,
  coalesce(
    (
      select json_agg(
        json_build_object(
          'path', pi.storage_path,
          'view', pi.view,
          'alt', pi.alt,
          'width', pi.width,
          'height', pi.height,
          'isPrimary', pi.is_primary
        )
        order by pi.is_primary desc, pi.position, pi.created_at
      )
      from public.product_images pi
      where pi.product_id = p.id
    ),
    '[]'::json
  ) as images
`;

const PRODUCT_FROM = `
  from public.products p
  join public.categories c on c.id = p.category_id
  left join public.badges b on b.id = p.badge_id
`;

function mapProduct(row) {
  const model = models[row.id];
  if (model) {
    row = {
      ...row,
      name: model.name,
      colorway: model.colorway,
      description: model.description,
      story: '',
      specs: [{ label: 'Modelo', value: model.code }, { label: 'Categoría', value: row.category }],
      price_cents: (model.salePrice ?? model.price) * 100,
      compare_at_price_cents: model.salePrice ? model.price * 100 : null,
      badge: model.salePrice ? 'Oferta' : row.badge,
      images: [0, 2, 3].map((index, position) => ({
        path: photo(model, index),
        view: ['lateral', 'alternate', 'top'][position],
        alt: model.name + ' · Vista ' + (position + 1),
        isPrimary: !position,
      })),
    };
  }
  const sizes = (Array.isArray(row.sizes) ? row.sizes : []).map((entry) => ({
    size: Number(entry.size),
    stock: Number(entry.stock),
  }));
  const totalStock = sizes.reduce((total, entry) => total + entry.stock, 0);

  const specs = (Array.isArray(row.specs) ? row.specs : []).map((spec) => ({
    label: spec.label,
    value: spec.value,
  }));

  const images = (Array.isArray(row.images) ? row.images : [])
    .map((image) => ({
      url: imageUrl(image.path),
      view: image.view,
      alt: image.alt || '',
      width: image.width,
      height: image.height,
      primary: Boolean(image.isPrimary),
    }))
    .filter((image) => image.url);

  const primaryImage = images.find((image) => image.primary) || images[0] || null;
  const fallbackArt = fallbackArtUrl(row.id);

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    price: money(row.price_cents),
    compareAt:
      row.compare_at_price_cents == null ? null : money(row.compare_at_price_cents),
    badge: row.badge || null,
    colorway: row.colorway,
    description: row.description,
    story: row.story,
    specs,
    // Paleta de respaldo para el SVG provisional. Cuando existan imágenes en
    // product_images, `art` y `images` apuntan a Supabase Storage.
    colors: row.art_colors || {},
    images,
    sizes,
    rating: Number(row.rating),
    reviews: Number(row.review_count),
    featured: row.featured,
    release: row.release,
    art: primaryImage ? primaryImage.url : fallbackArt,
    fallbackArt,
    totalStock,
    inStock: totalStock > 0,
    lowStock: totalStock > 0 && totalStock <= 12,
  };
}

async function listProducts() {
  const { rows } = await query(
    `select ${PRODUCT_COLUMNS} ${PRODUCT_FROM}
     where p.is_active
     order by p.featured desc, p.name asc`
  );
  return rows.map(mapProduct);
}

async function getProduct(id, client) {
  const { rows } = await exec(
    `select ${PRODUCT_COLUMNS} ${PRODUCT_FROM} where p.id = $1 and p.is_active`,
    [id],
    client
  );
  return rows[0] ? mapProduct(rows[0]) : null;
}

async function countProducts() {
  const { rows } = await query(
    'select count(*)::int as total from public.products where is_active'
  );
  return rows[0] ? rows[0].total : 0;
}

async function listCategories() {
  const { rows } = await query(
    'select name, slug, image_path from public.categories order by position, name'
  );
  return rows;
}

async function listBadges() {
  const { rows } = await query(
    'select label, code from public.badges order by position, label'
  );
  return rows;
}

/* -------------------------------------------------------------------------- */
/*  Carrito                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Devuelve el carrito activo de la sesión. Los usuarios reales de Supabase
 * usan una fila por `user_id`; la cuenta demo local y los invitados usan
 * `guest_token` con el id de la cookie.
 */
async function resolveCart(session, client) {
  const user = session && session.authUser;
  const userId = user && isUuid(user.id) ? user.id : null;

  if (userId) {
    const { rows } = await exec(
      `select * from public.carts
       where status = 'active' and user_id = $1`,
      [userId],
      client
    );
    if (rows[0]) return rows[0];

    // Al iniciar sesión, el carrito de invitado pasa a ser del usuario.
    const claimed = await exec(
      `update public.carts
       set user_id = $1, updated_at = now()
       where status = 'active' and guest_token = $2 and user_id is null
       returning *`,
      [userId, session.id],
      client
    );
    if (claimed.rows[0]) return claimed.rows[0];

    const created = await exec(
      'insert into public.carts (user_id) values ($1) returning *',
      [userId],
      client
    );
    return created.rows[0];
  }

  const { rows } = await exec(
    `select * from public.carts
     where status = 'active' and guest_token = $1`,
    [session.id],
    client
  );
  if (rows[0]) return rows[0];

  const created = await exec(
    'insert into public.carts (guest_token) values ($1) returning *',
    [session.id],
    client
  );
  return created.rows[0];
}

// El carrito y el pedido usan la misma ficha local sin alterar el catálogo compartido.
function catalogItem(row) {
  const model = models[row.product_id];
  if (!model) return row;
  return {
    ...row,
    name: model.name,
    colorway: model.colorway,
    unit_price_cents: (model.salePrice ?? model.price) * 100,
    image_path: photo(model),
  };
}

async function cartDetails(session, client) {
  const settings = await getSettings(client);
  const cart = await resolveCart(session, client);

  const { rows } = await exec(
    `select
       ci.id,
       ci.qty,
       ci.unit_price_cents,
       v.size,
       v.stock,
       p.id as product_id,
       p.name,
       c.name as category,
       p.colorway,
       (
         select pi.storage_path
         from public.product_images pi
         where pi.product_id = p.id
         order by pi.is_primary desc, pi.position, pi.created_at
         limit 1
       ) as image_path
     from public.cart_items ci
     join public.product_variants v on v.id = ci.variant_id
     join public.products p on p.id = v.product_id
     join public.categories c on c.id = p.category_id
     where ci.cart_id = $1 and p.is_active
     order by ci.created_at`,
    [cart.id],
    client
  );

  const items = [];

  for (const row of rows.map(catalogItem)) {
    const stock = Number(row.stock);
    if (stock <= 0) continue;

    const qty = Math.min(Number(row.qty), stock, settings.maxQtyPerItem);
    if (qty <= 0) continue;

    const price = money(row.unit_price_cents);
    items.push({
      id: row.id,
      productId: row.product_id,
      name: row.name,
      category: row.category,
      colorway: row.colorway,
      size: Number(row.size),
      qty,
      price,
      lineTotal: price * qty,
      art: artUrl(row.product_id, row.image_path),
      availableStock: stock,
      maxQty: Math.min(stock, settings.maxQtyPerItem),
    });
  }

  const subtotalCents = items.reduce(
    (total, item) => total + item.qty * Math.round(item.price * 100),
    0
  );
  const shippingCents =
    subtotalCents === 0 || subtotalCents >= settings.freeShippingFromCents
      ? 0
      : settings.shippingCostCents;

  return {
    items,
    count: items.reduce((total, item) => total + item.qty, 0),
    subtotal: money(subtotalCents),
    shipping: money(shippingCents),
    total: money(subtotalCents + shippingCents),
    freeShippingFrom: settings.freeShippingFrom,
    remainingForFreeShipping: money(
      Math.max(0, settings.freeShippingFromCents - subtotalCents)
    ),
    currency: settings.currency,
  };
}

async function addCartItem(session, { productId, size, qty }) {
  const settings = await getSettings();
  const wanted = Number.parseInt(qty, 10) || 1;
  const sizeNumber = Number(size);

  if (!Number.isFinite(sizeNumber)) {
    throw fail(400, 'Selecciona una talla válida.');
  }
  if (wanted < 1 || wanted > settings.maxQtyPerItem) {
    throw fail(400, `Puedes agregar entre 1 y ${settings.maxQtyPerItem} pares.`);
  }

  const { rows } = await query(
    `select v.id as variant_id, v.size, v.stock, p.price_cents
     from public.product_variants v
     join public.products p on p.id = v.product_id
     where p.id = $1 and v.size = $2 and p.is_active`,
    [String(productId || ''), sizeNumber]
  );

  const variant = rows[0];
  if (!variant) {
    const product = await getProduct(String(productId || ''));
    if (!product) throw fail(404, 'Ese modelo ya no está disponible.');
    throw fail(400, 'Selecciona una talla válida.');
  }

  if (Number(variant.stock) <= 0) {
    throw fail(409, 'Esa talla está agotada.');
  }

  const cart = await resolveCart(session);
  const existing = await query(
    'select qty from public.cart_items where cart_id = $1 and variant_id = $2',
    [cart.id, variant.variant_id]
  );

  const nextQty = Number(existing.rows[0] ? existing.rows[0].qty : 0) + wanted;

  if (nextQty > Number(variant.stock)) {
    throw fail(
      409,
      `Solo quedan ${variant.stock} pares en talla ${Number(variant.size)}.`
    );
  }

  await query(
    `insert into public.cart_items (cart_id, variant_id, qty, unit_price_cents)
     values ($1, $2, $3, $4)
     on conflict (cart_id, variant_id)
     do update set qty = excluded.qty,
                   unit_price_cents = excluded.unit_price_cents,
                   updated_at = now()`,
    [cart.id, variant.variant_id, nextQty, variant.price_cents]
  );

  return cartDetails(session);
}

async function updateCartItem(session, itemId, qty) {
  const settings = await getSettings();
  const wanted = Number.parseInt(qty, 10);

  if (!isUuid(itemId)) {
    throw fail(404, 'Ese artículo ya no está en el carrito.');
  }
  if (!Number.isFinite(wanted) || wanted < 1) {
    throw fail(400, 'La cantidad debe ser mayor a cero.');
  }
  if (wanted > settings.maxQtyPerItem) {
    throw fail(400, `El máximo por artículo es ${settings.maxQtyPerItem}.`);
  }

  const cart = await resolveCart(session);
  const { rows } = await query(
    `select ci.id, v.stock, v.size
     from public.cart_items ci
     join public.product_variants v on v.id = ci.variant_id
     where ci.id = $1 and ci.cart_id = $2`,
    [itemId, cart.id]
  );

  const item = rows[0];
  if (!item) throw fail(404, 'Ese artículo ya no está en el carrito.');

  if (wanted > Number(item.stock)) {
    throw fail(
      409,
      `Solo quedan ${item.stock} pares en talla ${Number(item.size)}.`
    );
  }

  await query(
    `update public.cart_items
     set qty = $1, updated_at = now()
     where id = $2 and cart_id = $3`,
    [wanted, itemId, cart.id]
  );

  return cartDetails(session);
}

async function removeCartItem(session, itemId) {
  if (!isUuid(itemId)) {
    throw fail(404, 'Ese artículo ya no está en el carrito.');
  }

  const cart = await resolveCart(session);

  await query('delete from public.cart_items where id = $1 and cart_id = $2', [
    itemId,
    cart.id,
  ]);

  return cartDetails(session);
}

/* -------------------------------------------------------------------------- */
/*  Pedidos                                                                   */
/* -------------------------------------------------------------------------- */

const ORDER_COLUMNS = `
  o.id,
  o.order_number,
  o.user_id,
  o.status,
  o.payment_method,
  o.subtotal_cents,
  o.shipping_cents,
  o.total_cents,
  o.customer_name,
  o.customer_email,
  o.customer_phone,
  o.shipping_address,
  o.shipping_city,
  o.shipping_state,
  o.shipping_zip,
  o.notes,
  to_char(o.eta, 'YYYY-MM-DD') as eta,
  o.created_at
`;

async function shapeOrders(rows, client) {
  if (!rows.length) return [];

  const items = await exec(
    `select order_id, product_id, product_name, category_name, colorway, size,
            qty, unit_price_cents, line_total_cents, image_path
     from public.order_items
     where order_id = any($1::uuid[])
     order by created_at`,
    [rows.map((row) => row.id)],
    client
  );

  const byOrder = new Map();
  for (const item of items.rows) {
    if (!byOrder.has(item.order_id)) byOrder.set(item.order_id, []);
    byOrder.get(item.order_id).push({
      productId: item.product_id,
      name: item.product_name,
      category: item.category_name,
      colorway: item.colorway,
      size: Number(item.size),
      qty: Number(item.qty),
      price: money(item.unit_price_cents),
      lineTotal: money(item.line_total_cents),
      art: artUrl(item.product_id, item.image_path),
    });
  }

  return rows.map((row) => ({
    id: row.order_number,
    createdAt: row.created_at.toISOString(),
    eta: row.eta,
    status: ORDER_STATUS_LABELS[row.status] || row.status,
    items: byOrder.get(row.id) || [],
    subtotal: money(row.subtotal_cents),
    shipping: money(row.shipping_cents),
    total: money(row.total_cents),
    customer: {
      name: row.customer_name,
      email: row.customer_email,
      phone: row.customer_phone,
      address: row.shipping_address,
      city: row.shipping_city,
      state: row.shipping_state,
      zip: row.shipping_zip,
      notes: row.notes || '',
    },
    payment: paymentLabel(row.payment_method),
    userId: row.user_id,
  }));
}

async function listOrders(user) {
  let rows;

  if (isUuid(user.id)) {
    ({ rows } = await query(
      `select ${ORDER_COLUMNS}
       from public.orders o
       where o.user_id = $1
       order by o.created_at desc`,
      [user.id]
    ));
  } else {
    // La cuenta demo local no existe en auth.users; sus pedidos se asocian
    // por el correo de contacto para que pueda ver su historial.
    ({ rows } = await query(
      `select ${ORDER_COLUMNS}
       from public.orders o
       where o.user_id is null and lower(o.customer_email) = lower($1)
       order by o.created_at desc`,
      [user.email]
    ));
  }

  return shapeOrders(rows);
}

async function createOrder(session, customer, paymentMethod) {
  return withTransaction(async (client) => {
    const cart = await resolveCart(session, client);

    const { rows: cartRows } = await client.query(
      `select
         ci.id,
         ci.qty,
         ci.unit_price_cents,
         v.id as variant_id,
         v.size,
         v.stock,
         v.sku,
         p.id as product_id,
         p.name,
         c.name as category,
         p.colorway,
         (
           select pi.storage_path
           from public.product_images pi
           where pi.product_id = p.id
           order by pi.is_primary desc, pi.position, pi.created_at
           limit 1
         ) as image_path
       from public.cart_items ci
       join public.product_variants v on v.id = ci.variant_id
       join public.products p on p.id = v.product_id
       join public.categories c on c.id = p.category_id
       where ci.cart_id = $1 and p.is_active
       order by ci.created_at
       for update of v`,
      [cart.id]
    );

    const rows = cartRows.map(catalogItem);
    if (!rows.length) throw fail(400, 'Tu carrito está vacío.');

    const settings = await getSettings(client);

    for (const item of rows) {
      if (Number(item.stock) < Number(item.qty)) {
        throw fail(
          409,
          `Ya no hay suficientes pares de ${item.name} en talla ${Number(
            item.size
          )}. Ajusta tu carrito.`
        );
      }
    }

    const subtotalCents = rows.reduce(
      (total, item) => total + Number(item.qty) * Number(item.unit_price_cents),
      0
    );
    const shippingCents =
      subtotalCents === 0 || subtotalCents >= settings.freeShippingFromCents
        ? 0
        : settings.shippingCostCents;
    const user = session.authUser;
    const userId = user && isUuid(user.id) ? user.id : null;

    const orderResult = await client.query(
      `insert into public.orders (
         user_id, status, payment_method, payment_status, currency,
         subtotal_cents, shipping_cents, total_cents,
         customer_name, customer_email, customer_phone,
         shipping_address, shipping_city, shipping_state, shipping_zip,
         notes, eta
       ) values (
         $1, 'preparing', $2, 'pending', $3,
         $4, $5, $6,
         $7, $8, $9,
         $10, $11, $12, $13,
         $14, (current_date + interval '5 days')::date
       )
       returning id, order_number, status, created_at, to_char(eta, 'YYYY-MM-DD') as eta`,
      [
        userId,
        paymentMethod,
        settings.currency,
        subtotalCents,
        shippingCents,
        subtotalCents + shippingCents,
        customer.name,
        customer.email,
        customer.phone,
        customer.address,
        customer.city,
        customer.state,
        customer.zip,
        customer.notes || '',
      ]
    );

    const order = orderResult.rows[0];

    for (const item of rows) {
      const lineTotal = Number(item.qty) * Number(item.unit_price_cents);

      await client.query(
        `insert into public.order_items (
           order_id, product_id, variant_id, product_name, category_name,
           colorway, size, sku, qty, unit_price_cents, line_total_cents, image_path
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          order.id,
          item.product_id,
          item.variant_id,
          item.name,
          item.category,
          item.colorway,
          item.size,
          item.sku,
          item.qty,
          item.unit_price_cents,
          lineTotal,
          item.image_path,
        ]
      );

      const stock = await client.query(
        `update public.product_variants
         set stock = stock - $1, updated_at = now()
         where id = $2 and stock >= $1
         returning stock`,
        [item.qty, item.variant_id]
      );

      if (!stock.rowCount) {
        throw fail(
          409,
          `Ya no hay suficientes pares de ${item.name} en talla ${Number(
            item.size
          )}. Ajusta tu carrito.`
        );
      }

      await client.query(
        `insert into public.inventory_movements (variant_id, order_id, delta, reason)
         values ($1, $2, $3, 'sale')`,
        [item.variant_id, order.id, -Number(item.qty)]
      );
    }

    await client.query(
      `update public.carts
       set status = 'converted', updated_at = now()
       where id = $1`,
      [cart.id]
    );

    const full = await client.query(
      `select ${ORDER_COLUMNS}
       from public.orders o
       where o.id = $1`,
      [order.id]
    );

    const shaped = await shapeOrders(full.rows, client);
    return shaped[0];
  });
}

module.exports = {
  isUuid,
  money,
  imageUrl,
  fallbackArtUrl,
  artUrl,
  getSettings,
  getStates,
  listProducts,
  getProduct,
  countProducts,
  listCategories,
  listBadges,
  cartDetails,
  addCartItem,
  updateCartItem,
  removeCartItem,
  listOrders,
  createOrder,
};
