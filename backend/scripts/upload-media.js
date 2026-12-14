/**
 * TENZ — Carga de imágenes a Supabase Storage.
 *
 * Sube las imágenes locales al bucket público configurado (por defecto `tenz-media`)
 * y registra sus rutas en `public.product_images` y `public.categories`.
 *
 * Estructura esperada dentro de la carpeta origen (por defecto `./media`):
 *   media/
 *     products/
 *       atlas-01/
 *         lateral.webp   (o .jpg / .jpeg / .png / .avif — vista principal)
 *         top.webp
 *         heel.webp
 *         detail.webp
 *         lifestyle.webp
 *     categories/
 *       running.webp
 *       basketball.webp
 *       lifestyle.webp
 *
 * Uso:
 *   npm run upload-media
 *   npm run upload-media -- /ruta/a/carpeta-media
 */

'use strict';

const fs = require('fs');
const path = require('path');
const {
  MEDIA_BUCKET,
  getSupabaseAdmin,
  withTransaction,
  closePool,
} = require('../supabase');

const CONTENT_TYPES = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
};

const VALID_VIEWS = ['lateral', 'top', 'heel', 'detail', 'lifestyle'];
const VIEW_ORDER = new Map(VALID_VIEWS.map((view, index) => [view, index + 1]));

function listImageFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => {
      if (!entry.isFile()) return false;
      const ext = path.extname(entry.name).toLowerCase();
      return Object.prototype.hasOwnProperty.call(CONTENT_TYPES, ext);
    })
    .map((entry) => entry.name)
    .sort();
}

async function ensurePublicBucket(supabase) {
  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) throw new Error(`No se pudieron consultar los buckets: ${error.message}`);

  const existing = (buckets || []).find((bucket) => bucket.name === MEDIA_BUCKET);
  if (!existing) {
    const { error: createError } = await supabase.storage.createBucket(MEDIA_BUCKET, {
      public: true,
    });
    if (createError) {
      throw new Error(`No se pudo crear el bucket "${MEDIA_BUCKET}": ${createError.message}`);
    }
    console.log(`[upload-media] Bucket público "${MEDIA_BUCKET}" creado.`);
    return;
  }

  if (!existing.public) {
    const { error: updateError } = await supabase.storage.updateBucket(MEDIA_BUCKET, {
      public: true,
    });
    if (updateError) {
      throw new Error(`No se pudo hacer público "${MEDIA_BUCKET}": ${updateError.message}`);
    }
  }
}

async function uploadFile(supabase, localPath, storagePath) {
  const ext = path.extname(localPath).toLowerCase();
  const contentType = CONTENT_TYPES[ext];
  const buffer = fs.readFileSync(localPath);

  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(storagePath, buffer, {
      contentType,
      upsert: true,
      cacheControl: '3600',
    });

  if (error) {
    throw new Error(`Error al subir ${storagePath}: ${error.message}`);
  }
}

async function run() {
  const mediaRoot = path.resolve(process.cwd(), process.argv[2] || 'media');
  if (!fs.existsSync(mediaRoot)) {
    console.log(
      `[upload-media] No existe la carpeta ${mediaRoot}.\n` +
        'Crea media/products/<id>/<vista>.webp o media/categories/<slug>.webp y vuelve a ejecutar.'
    );
    return;
  }

  const supabase = getSupabaseAdmin();
  await ensurePublicBucket(supabase);

  const productsDir = path.join(mediaRoot, 'products');
  const categoriesDir = path.join(mediaRoot, 'categories');

  const productUploads = [];
  if (fs.existsSync(productsDir)) {
    const productIds = fs
      .readdirSync(productsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    for (const productId of productIds) {
      const folder = path.join(productsDir, productId);
      const files = listImageFiles(folder);
      for (const fileName of files) {
        const stem = path.basename(fileName, path.extname(fileName)).toLowerCase();
        const view = VALID_VIEWS.includes(stem) ? stem : 'detail';
        const storagePath = `products/${productId}/${fileName}`;
        await uploadFile(supabase, path.join(folder, fileName), storagePath);
        productUploads.push({
          productId,
          view,
          storagePath,
          position: VIEW_ORDER.get(view) || 99,
        });
      }
    }
  }

  const categoryUploads = [];
  for (const fileName of listImageFiles(categoriesDir)) {
    const slug = path.basename(fileName, path.extname(fileName)).toLowerCase();
    const storagePath = `categories/${fileName}`;
    await uploadFile(supabase, path.join(categoriesDir, fileName), storagePath);
    categoryUploads.push({ slug, storagePath });
  }

  if (!productUploads.length && !categoryUploads.length) {
    console.log(`[upload-media] No se encontraron imágenes válidas dentro de ${mediaRoot}.`);
    return;
  }

  const summary = await withTransaction(async (client) => {
    const byProduct = new Map();
    for (const item of productUploads) {
      if (!byProduct.has(item.productId)) byProduct.set(item.productId, []);
      byProduct.get(item.productId).push(item);
    }

    let imagesSynced = 0;
    for (const [productId, items] of byProduct.entries()) {
      const productCheck = await client.query(
        'select id, name, colorway from public.products where id = $1',
        [productId]
      );
      if (!productCheck.rows[0]) {
        console.warn(`[upload-media] Producto "${productId}" no existe en PostgreSQL; se omite.`);
        continue;
      }

      const product = productCheck.rows[0];
      items.sort((a, b) => a.position - b.position || a.storagePath.localeCompare(b.storagePath));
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
        imagesSynced += 1;
      }
    }

    let categoriesSynced = 0;
    for (const category of categoryUploads) {
      const updated = await client.query(
        `update public.categories
         set image_path = $1
         where lower(slug) = lower($2) or lower(name) = lower($2)`,
        [category.storagePath, category.slug]
      );
      categoriesSynced += updated.rowCount;
    }

    return { imagesSynced, categoriesSynced };
  });

  console.log('[upload-media] Imágenes sincronizadas:', summary);
}

run()
  .catch((error) => {
    console.error('[upload-media] Error:', error.message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
