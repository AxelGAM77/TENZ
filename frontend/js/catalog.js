/**
 * TENZ — Página: catálogo
 */

(() => {
  'use strict';

  const {
    $,
    $$,
    state,
    formatMoney,
    formatSize,
    escapeHtml,
    debounce,
    api,
    productCard,
  } = window.TENZ;

  /* ------------------------------------------------------------------------ */
  /*  Página: catálogo                                                         */
  /* ------------------------------------------------------------------------ */

  async function initCatalog() {
    const grid = $('[data-product-grid]');
    const filtersBody = $('[data-filters-body]');
    const filtersPanel = $('[data-filters]');
    const filtersToggle = $('[data-filters-toggle]');
    const empty = $('[data-empty]');
    const countEl = $('[data-results-count]');
    const sortSelect = $('[data-sort]');
    const activeWrap = $('[data-active-filters]');
    if (!grid || !filtersBody) return;

    let meta;
    try {
      meta = await api('/api/meta');
      state.meta = meta;
    } catch (error) {
      const isLocalDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
      const detail = error && error.message ? escapeHtml(error.message) : '';
      const hint = isLocalDev
        ? `<br><small class="grid-error__hint">${detail}<br>API: ${escapeHtml(window.TENZ.apiUrl || 'sin configurar')} · ¿está corriendo el backend? (<code>./dev.sh</code>)</small>`
        : '';
      grid.innerHTML = `<p class="grid-error">No pudimos cargar el catálogo. <a class="text-link" href="/catalog.html">Reintentar</a>${hint}</p>`;
      grid.removeAttribute('aria-busy');
      filtersBody.innerHTML = '';
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const filtersState = {
      q: params.get('q') || '',
      category: params.get('category') || '',
      size: params.get('size') ? Number(params.get('size')) : null,
      maxPrice: params.get('max') ? Number(params.get('max')) : null,
      badge: params.get('badge') || '',
      inStock: params.get('stock') === '1',
      sort: params.get('sort') || 'featured',
    };

    if (filtersState.size && !meta.sizes.some((entry) => entry.size === filtersState.size)) {
      filtersState.size = null;
    }
    if (filtersState.category && !meta.categories.some((entry) => entry.name === filtersState.category)) {
      filtersState.category = '';
    }
    if (filtersState.badge && !meta.badges.some((entry) => entry.name === filtersState.badge)) {
      filtersState.badge = '';
    }
    if (
      filtersState.maxPrice &&
      (filtersState.maxPrice < meta.price.min || filtersState.maxPrice > meta.price.max)
    ) {
      filtersState.maxPrice = null;
    }
    if (!['featured', 'newest', 'price-asc', 'price-desc', 'name'].includes(filtersState.sort)) {
      filtersState.sort = 'featured';
    }
    if (sortSelect) sortSelect.value = filtersState.sort;

    let requestId = 0;

    function renderFilters() {
      const currentMax = filtersState.maxPrice || meta.price.max;

      filtersBody.innerHTML = `
        <div class="filter-group">
          <label class="filter-group__title" for="filter-search">Buscar</label>
          <div class="filter-search">
            <input id="filter-search" type="search" data-filter-search value="${escapeHtml(filtersState.q)}" placeholder="Modelo o colorway" autocomplete="off">
          </div>
        </div>

        <fieldset class="filter-group">
          <legend class="filter-group__title">Categoría</legend>
          <div class="filter-options">
            ${meta.categories.map((category) => `
              <label class="filter-option">
                <input type="checkbox" data-filter="category" value="${escapeHtml(category.name)}" ${filtersState.category === category.name ? 'checked' : ''}>
                <span class="filter-option__box" aria-hidden="true"></span>
                <span class="filter-option__label">${escapeHtml(category.name)}</span>
                <span class="filter-option__count">${category.count}</span>
              </label>`).join('')}
          </div>
        </fieldset>

        <fieldset class="filter-group">
          <legend class="filter-group__title">Talla</legend>
          <div class="filter-sizes">
            ${meta.sizes.map((entry) => `
              <label class="filter-size">
                <input type="checkbox" data-filter="size" value="${entry.size}" ${filtersState.size === entry.size ? 'checked' : ''}>
                <span>${formatSize(entry.size)}</span>
              </label>`).join('')}
          </div>
        </fieldset>

        <fieldset class="filter-group">
          <legend class="filter-group__title">Etiqueta</legend>
          <div class="filter-badges">
            ${meta.badges.map((entry) => `
              <label class="filter-badge">
                <input type="checkbox" data-filter="badge" value="${escapeHtml(entry.name)}" ${filtersState.badge === entry.name ? 'checked' : ''}>
                <span>${escapeHtml(entry.name)}</span>
              </label>`).join('')}
          </div>
        </fieldset>

        <div class="filter-group">
          <div class="filter-range__head">
            <label class="filter-group__title" for="filter-price">Precio máximo</label>
            <output class="filter-range__output" data-price-output for="filter-price">${formatMoney(currentMax)}</output>
          </div>
          <input class="filter-range" id="filter-price" type="range" min="${meta.price.min}" max="${meta.price.max}" step="100" value="${currentMax}" data-filter="max">
          <div class="filter-range__scale">
            <span>${formatMoney(meta.price.min)}</span>
            <span>${formatMoney(meta.price.max)}</span>
          </div>
        </div>

        <label class="filter-switch">
          <input type="checkbox" data-filter="stock" ${filtersState.inStock ? 'checked' : ''}>
          <span class="filter-switch__track" aria-hidden="true"></span>
          <span class="filter-switch__text">Solo disponibles</span>
        </label>
      `;

      const search = $('[data-filter-search]', filtersBody);
      if (search) {
        const runSearch = debounce(() => {
          filtersState.q = search.value.trim();
          renderActiveFilters();
          apply();
        }, 350);

        search.addEventListener('input', runSearch);
        search.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          filtersState.q = search.value.trim();
          renderActiveFilters();
          apply();
        });
      }
    }

    function syncControls() {
      $$('input[data-filter]', filtersBody).forEach((input) => {
        const name = input.dataset.filter;
        if (name === 'category') input.checked = filtersState.category === input.value;
        else if (name === 'badge') input.checked = filtersState.badge === input.value;
        else if (name === 'size') input.checked = filtersState.size === Number(input.value);
        else if (name === 'stock') input.checked = filtersState.inStock;
        else if (name === 'max') {
          input.value = filtersState.maxPrice || meta.price.max;
          const output = $('[data-price-output]', filtersBody);
          if (output) output.textContent = formatMoney(input.value);
        }
      });

      const search = $('[data-filter-search]', filtersBody);
      if (search) search.value = filtersState.q;
    }

    function renderActiveFilters() {
      if (!activeWrap) return;
      const chips = [];

      if (filtersState.category) chips.push({ key: 'category', label: `Categoría: ${filtersState.category}` });
      if (filtersState.size) chips.push({ key: 'size', label: `Talla ${formatSize(filtersState.size)}` });
      if (filtersState.badge) chips.push({ key: 'badge', label: `Etiqueta: ${filtersState.badge}` });
      if (filtersState.q) chips.push({ key: 'q', label: `Búsqueda: “${filtersState.q}”` });
      if (filtersState.maxPrice) chips.push({ key: 'max', label: `Hasta ${formatMoney(filtersState.maxPrice)}` });
      if (filtersState.inStock) chips.push({ key: 'stock', label: 'Solo disponibles' });

      activeWrap.innerHTML = chips.map((chip) => `
        <button class="filter-pill" type="button" data-remove-filter="${chip.key}">
          <span>${escapeHtml(chip.label)}</span>
          <span aria-hidden="true">×</span>
          <span class="visually-hidden">Quitar filtro</span>
        </button>`).join('');
    }

    function renderResults(data) {
      if (countEl) {
        countEl.textContent =
          data.total === 0
            ? '0 pares disponibles'
            : `${data.total} ${data.total === 1 ? 'par disponible' : 'pares disponibles'}`;
      }

      if (!data.items.length) {
        grid.innerHTML = '';
        grid.hidden = true;
        if (empty) empty.hidden = false;
        return;
      }

      grid.hidden = false;
      if (empty) empty.hidden = true;
      grid.innerHTML = data.items.map(productCard).join('');
    }

    async function apply() {
      const apiParams = new URLSearchParams();
      if (filtersState.q) apiParams.set('q', filtersState.q);
      if (filtersState.category) apiParams.set('category', filtersState.category);
      if (filtersState.size) apiParams.set('size', String(filtersState.size));
      if (filtersState.maxPrice) apiParams.set('maxPrice', String(filtersState.maxPrice));
      if (filtersState.badge) apiParams.set('badge', filtersState.badge);
      if (filtersState.inStock) apiParams.set('inStock', '1');
      if (filtersState.sort) apiParams.set('sort', filtersState.sort);

      const urlParams = new URLSearchParams();
      if (filtersState.q) urlParams.set('q', filtersState.q);
      if (filtersState.category) urlParams.set('category', filtersState.category);
      if (filtersState.size) urlParams.set('size', String(filtersState.size));
      if (filtersState.maxPrice) urlParams.set('max', String(filtersState.maxPrice));
      if (filtersState.badge) urlParams.set('badge', filtersState.badge);
      if (filtersState.inStock) urlParams.set('stock', '1');
      if (filtersState.sort !== 'featured') urlParams.set('sort', filtersState.sort);

      const search = urlParams.toString();
      window.history.replaceState(null, '', `/catalog.html${search ? `?${search}` : ''}`);
      document.title = filtersState.category
        ? `${filtersState.category} — Catálogo TENZ`
        : 'Catálogo — TENZ';

      const currentRequest = ++requestId;
      grid.setAttribute('aria-busy', 'true');
      if (countEl) countEl.textContent = 'Buscando pares…';

      try {
        const data = await api(`/api/products?${apiParams.toString()}`);
        if (currentRequest !== requestId) return;
        renderResults(data);
      } catch (error) {
        if (currentRequest !== requestId) return;
        grid.hidden = false;
        grid.innerHTML = `<p class="grid-error">No pudimos cargar el catálogo. <a class="text-link" href="/catalog.html">Reintentar</a></p>`;
        if (countEl) countEl.textContent = 'Algo salió mal.';
      } finally {
        if (currentRequest === requestId) grid.removeAttribute('aria-busy');
      }
    }

    function clearFilters() {
      filtersState.q = '';
      filtersState.category = '';
      filtersState.size = null;
      filtersState.maxPrice = null;
      filtersState.badge = '';
      filtersState.inStock = false;
      syncControls();
      renderActiveFilters();
      apply();
    }

    filtersBody.addEventListener('change', (event) => {
      const input = event.target.closest('input[data-filter]');
      if (!input) return;
      const name = input.dataset.filter;

      if (name === 'category' || name === 'badge' || name === 'size') {
        const value = name === 'size' ? Number(input.value) : input.value;
        filtersState[name] = input.checked ? value : (name === 'size' ? null : '');
        if (input.checked) {
          $$(`input[data-filter="${name}"]`, filtersBody).forEach((other) => {
            if (other !== input) other.checked = false;
          });
        }
      } else if (name === 'stock') {
        filtersState.inStock = input.checked;
      } else if (name === 'max') {
        filtersState.maxPrice = Number(input.value) >= meta.price.max ? null : Number(input.value);
      }

      renderActiveFilters();
      apply();
    });

    filtersBody.addEventListener('input', (event) => {
      if (!event.target.matches('input[data-filter="max"]')) return;
      const output = $('[data-price-output]', filtersBody);
      if (output) output.textContent = formatMoney(event.target.value);
    });

    if (activeWrap) {
      activeWrap.addEventListener('click', (event) => {
        const button = event.target.closest('[data-remove-filter]');
        if (!button) return;
        const key = button.dataset.removeFilter;
        if (key === 'size') filtersState.size = null;
        else if (key === 'stock') filtersState.inStock = false;
        else if (key === 'max') filtersState.maxPrice = null;
        else filtersState[key] = '';
        syncControls();
        renderActiveFilters();
        apply();
      });
    }

    $$('[data-clear-filters]').forEach((button) => {
      button.addEventListener('click', clearFilters);
    });

    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        filtersState.sort = sortSelect.value;
        apply();
      });
    }

    if (filtersToggle && filtersPanel) {
      filtersToggle.addEventListener('click', () => {
        const open = filtersPanel.classList.toggle('is-open');
        filtersToggle.setAttribute('aria-expanded', String(open));
        filtersToggle.textContent = open ? 'Ocultar filtros' : 'Filtros';
      });
    }

    renderFilters();
    renderActiveFilters();
    apply();
  }


  window.TENZ.init(initCatalog);
})();
