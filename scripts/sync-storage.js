/**
 * TENZ — Sincronización de Supabase Storage hacia PostgreSQL.
 *
 * Recorre los archivos que ya existen dentro del bucket público (`tenz-media`
 * por defecto) y registra sus rutas en `public.product_images` y
 * `public.categories.image_path`.
 *
 * Convenciones reconocidas dentro del bucket:
 *   - products/<product_id>/<view>.<ext>   (view: lateral, top, heel, detail, lifestyle)
 *   - <product_id>/<view>.<ext>
 *   - <product_id>.<ext> o <product_id>-<view>.<ext>
 *   - categories/<slug>.<ext>
 *
 * Uso:
 *   npm run sync-media
 *   npm run sync-media -- --product=atlas-01   (asigna archivos sin prefijo a un producto)
 */

'use strict';

const path = require('path');
const {
  MEDIA_BUCKET,
  getSupabaseAdmin,
  withTransaction,
  closePool,
} = require('../supabase');

const IMAGE_EXTENSIONS = new Set(['.webp', '.png', '.jpg', '.jpeg', '.avif', '.gif']);
const VALID_VIEWS = ['lateral', 'top', 'heel', 'detail', 'lifestyle'];
const VIEW_ORDER = new Map(VALID_VIEWS.map((view, index) => [view, index + 1]));

function isImageName(name) {
  return IMAGE_EXTENSIONS.has(path.extname(String(name || '')).toLowerCase());
}

async function listBucketFiles(supabase, prefix = '') {
  const collected = [];
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).list(prefix, {
    limit: 100,
    sortBy: { column: 'name', order: 'asc' },
  });

  if (error) {
    throw new Error(`No se pudo listar "${prefix || '/'}" en ${MEDIA_BUCKET}: ${error.message}`);
  }

  for (const entry of data || []) {
    if (!entry || !entry.name || entry.name === '.emptyFolderPlaceholder') continue;
    const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;

    // En Supabase Storage las carpetas suelen venir con id === null.
    if (entry.id === null) {
      const nested = await listBucketFiles(supabase, fullPath);
      collected.push(...nested);
    } else if (isImageName(entry.name)) {
      collected.push(fullPath);
    }
  }

  return collected;
}

async function ensureBucketPublic(supabase) {
  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) throw new Error(`No se pudieron consultar los buckets: ${error.message}`);

  const existing = (buckets || []).find((bucket) => bucket.name === MEDIA_BUCKET);
  if (!existing) {
    throw new Error(`El bucket "${MEDIA_BUCKET}" no existe en Supabase Storage.`);
  }

  if (!existing.public) {
    const { error: updateError } = await supabase.storage.updateBucket(MEDIA_BUCKET, {
      public: true,
    });
    if (updateError) {
      throw new Error(`No se pudo hacer público "${MEDIA_BUCKET}": ${updateError.message}`);
    }
    console.log(`[sync-media] Bucket "${MEDIA_BUCKET}" marcado como público.`);
  }
}

function parseArgs(argv) {
  let targetProduct = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--product=')) {
      targetProduct = arg.slice('--product='.length).trim();
    } else if (arg === '--product' && argv[i + 1]) {
      targetProduct = String(argv[i + 1]).trim();
      i += 1;
    }
  }
  return { targetProduct };
}

function classifyStoragePath(storagePath, productIds) {
  const parts = storagePath.split('/').filter(Boolean);
  if (!parts.length) return null;

  if (parts[0].toLowerCase() === 'categories' && parts.length >= 2) {
    const stem = path.basename(parts[1], path.extname(parts[1])).toLowerCase();
    return { type: 'category', slug: stem, storagePath };
  }

  if (parts[0].toLowerCase() === 'products' && parts.length >= 3) {
    const productId = parts[1];
    if (!productIds.has(productId)) return null;
    const stem = path.basename(parts[2], path.extname(parts[2])).toLowerCase();
    const view = VALID_VIEWS.includes(stem) ? stem : 'detail';
    return { type: 'product', productId, view, storagePath };
  }

  if (parts.length === 2 && productIds.has(parts[0])) {
    const stem = path.basename(parts[1], path.extname(parts[1])).toLowerCase();
    const view = VALID_VIEWS.includes(stem) ? stem : 'lateral';
    return { type: 'product', productId: parts[0], view, storagePath };
  }

  if (parts.length === 1) {
    const stem = path.basename(parts[0], path.extname(parts[0])).toLowerCase();
    if (productIds.has(stem)) {
      return { type: 'product', productId: stem, view: 'lateral', storagePath };
    }
    for (const id of productIds) {
      if (stem.startsWith(`${id}-`) || stem.startsWith(`${id}_`)) {
        const suffix = stem.slice(id.length + 1);
        const view = VALID_VIEWS.includes(suffix) ? suffix : 'lateral';
        return { type: 'product', productId: id, view, storagePath };
      }
    }
  }

  return null;
}

async function run() {
  const { targetProduct } = parseArgs(process.argv.slice(2));
  const supabase = getSupabaseAdmin();
  await ensureBucketPublic(supabase);

  const files = await listBucketFiles(supabase);
  if (!files.length) {
    console.log(`[sync-media] El bucket "${MEDIA_BUCKET}" no tiene imágenes todavía.`);
    return;
  }

  const summary = await withTransaction(async (client) => {
    const { rows: products } = await client.query(
      'select id, name, colorway from public.products'
    );
    const productMap = new Map(products.map((row) => [row.id, row]));
    const productIds = new Set(productMap.keys());

    if (targetProduct && !productIds.has(targetProduct)) {
      throw new Error(`El producto "${targetProduct}" no existe en public.products.`);
    }

    const byProduct = new Map();
    const categories = [];
    const unmatched = [];

    for (const file of files) {
      let match = classifyStoragePath(file, productIds);
      if (!match && targetProduct) {
        match = { type: 'product', productId: targetProduct, view: 'lateral', storagePath: file };
      }
      if (!match) {
        unmatched.push(file);
        continue;
      }
      if (match.type === 'category') {
        categories.push(match);
      } else {
        if (!byProduct.has(match.productId)) byProduct.set(match.productId, []);
        byProduct.get(match.productId).push(match);
      }
    }

    let productImagesSynced = 0;
    for (const [productId, items] of byProduct.entries()) {
      const product = productMap.get(productId);
      items.sort((a, b) => {
        const orderA = VIEW_ORDER.get(a.view) || 99;
        const orderB = VIEW_ORDER.get(b.view) || 99;
        return orderA - orderB || a.storagePath.localeCompare(b.storagePath);
      });

      const hasLateral = items.some((item) => item.view === 'lateral');
      await client.query('delete from public.product_images where product_id = $1', [productId]);

      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        const isPrimary = hasLateral ? item.view === 'lateral' : index === 0;
        const alt = `${product.name} (${product.colorway}) - ${item.view}`;
        await client.query(
          `insert into public.product_images (
             product_id, storage_path, view, alt, position, is_primary
           ) values ($1, $2, $3, $4, $5, $6)`,
          [productId, item.storagePath, item.view, alt, index + 1, isPrimary]
        );
        productImagesSynced += 1;
      }
    }

    let categoriesSynced = 0;
    for (const item of categories) {
      const updated = await client.query(
        `update public.categories
         set image_path = $1
         where lower(slug) = lower($2) or lower(name) = lower($2)`,
        [item.storagePath, item.slug]
      );
      categoriesSynced += updated.rowCount;
    }

    return {
      totalFilesFound: files.length,
      productImagesSynced,
      categoriesSynced,
      unmatched,
    };
  });

  console.log('[sync-media] Resultado:', summary);
  if (summary.unmatched && summary.unmatched.length) {
    console.log(
      '[sync-media] Sugerencia: usa "npm run sync-media -- --product=<product_id>" para asignar archivos sin prefijo.'
    );
  }
}

run()
  .catch((error) => {
    console.error('[sync-media] Error:', error.message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
