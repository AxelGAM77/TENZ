/**
 * TENZ — Página: inicio
 */

(() => {
  'use strict';

  const {
    $,
    state,
    escapeHtml,
    api,
    assetUrl,
    fallbackArtUrl,
    isStorageMediaUrl,
    applyMediaImage,
    productCard,
    productImage,
  } = window.TENZ;

  /* ------------------------------------------------------------------------ */
  /*  Página: inicio                                                           */
  /* ------------------------------------------------------------------------ */

  async function initHome() {
    const grid = $('[data-featured-grid]');
    const categoryGrid = $('[data-category-grid]');
    const categoryArt = {
      Running: 'atlas-01',
      Basketball: 'kobalt-dunk',
      Lifestyle: 'rift-court',
    };
    const categoryTone = {
      Running: 'dark',
      Basketball: 'cobalt',
      Lifestyle: 'light',
    };

    try {
      const [featured, meta] = await Promise.all([
        api('/api/products?featured=1&limit=4'),
        api('/api/meta'),
      ]);
      state.meta = meta;

      if (grid) {
        grid.innerHTML = featured.items.map(productCard).join('');
        grid.removeAttribute('aria-busy');
      }

      let heroProduct = featured.items.find((product) => product.id === 'atlas-01');
      if (!heroProduct) {
        try {
          const data = await api('/api/products/atlas-01');
          heroProduct = data.product;
        } catch (error) {
          heroProduct = featured.items[0] || null;
        }
      }

      const heroImage = $('[data-hero-image]');
      if (heroImage && heroProduct) {
        $('.hero__sticker-name').textContent = heroProduct.name;
        $('.hero__sticker-price').textContent = window.TENZ.formatMoney(heroProduct.price);
        applyMediaImage(heroImage, productImage(heroProduct), {
          fallback: fallbackArtUrl(heroProduct.id),
        });
        heroImage.alt = `Tenis ${heroProduct.name} en colorway ${heroProduct.colorway}`;
      }

      const techImage = $('[data-tech-image]');
      if (techImage && heroProduct) {
        applyMediaImage(techImage, productImage(heroProduct, 'top'), {
          fallback: fallbackArtUrl(heroProduct.id, 'top'),
        });
        techImage.alt = `Otra vista de ${heroProduct.name}`;
      }

      if (categoryGrid) {
        categoryGrid.innerHTML = meta.categories.map((category) => {
          const artId = categoryArt[category.name] || 'atlas-01';
          const tone = categoryTone[category.name] || 'light';
          const repProduct = featured.items.find((product) => product.id === artId);
          const repArt = repProduct && Array.isArray(repProduct.images) && repProduct.images.length
            ? productImage(repProduct)
            : null;
          const fallback = repArt || fallbackArtUrl(artId);
          const art = assetUrl(category.image || fallback);
          const hasPhoto = isStorageMediaUrl(art);
          return `
            <a class="category-card category-card--${tone}${hasPhoto ? ' has-photo' : ''}" data-media-frame href="/catalog.html?category=${encodeURIComponent(category.name)}">
              <span class="category-card__copy">
                <span class="category-card__name">${escapeHtml(category.name)}</span>
                <span class="category-card__count">${category.count} ${category.count === 1 ? 'modelo' : 'modelos'}</span>
              </span>
              <img class="category-card__art" src="${escapeHtml(art)}"${hasPhoto ? ` data-fallback-src="${escapeHtml(fallback)}"` : ''} alt="" width="640" height="400" loading="lazy">
              <span class="category-card__cta" aria-hidden="true">Explorar categoría</span>
            </a>`;
        }).join('');
        categoryGrid.removeAttribute('aria-busy');
      }
    } catch (error) {
      if (grid) {
        grid.innerHTML = `
          <p class="grid-error">No pudimos cargar los drops. <a class="text-link" href="/index.html">Reintentar</a></p>`;
        grid.removeAttribute('aria-busy');
      }
      if (categoryGrid) {
        categoryGrid.innerHTML = '';
        categoryGrid.removeAttribute('aria-busy');
      }
    }
  }


  window.TENZ.init(initHome);
})();
