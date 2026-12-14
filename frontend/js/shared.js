/**
 * TENZ — Frontend compartido
 * Utilidades, chrome del sitio (header, tema y navegación),
 * sesión/carrito globales, tarjetas de producto y arranque común.
 * Cada página carga además su propio archivo y registra su inicializador.
 */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------ */
  /*  Utilidades                                                               */
  /* ------------------------------------------------------------------------ */

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  const page = document.body.dataset.page || 'home';
  const MAX_QTY = 10;

  /* ------------------------------------------------------------------------ */
  /*  Configuración y credenciales del navegador                               */
  /*  El API vive en otro dominio (Vercel), por eso se usa un token Bearer y   */
  /*  un identificador de invitado propio en lugar de cookies de sesión.      */
  /* ------------------------------------------------------------------------ */

  const CONFIG = window.TENZ_CONFIG || {};
  const API_URL = String(CONFIG.apiUrl || '').replace(/\/+$/, '');
  const GUEST_TOKEN_KEY = 'tenz-guest-token';
  const DEMO_TOKEN_KEY = 'tenz-demo-token';
  let memoryGuestToken = null;

  function randomToken() {
    return window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  }

  function getGuestToken() {
    try {
      let token = window.localStorage.getItem(GUEST_TOKEN_KEY);
      if (!token || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
        token = randomToken();
        window.localStorage.setItem(GUEST_TOKEN_KEY, token);
      }
      return token;
    } catch (error) {
      // Sin localStorage (modo privado): al menos se mantiene durante la página.
      if (!memoryGuestToken) memoryGuestToken = randomToken();
      return memoryGuestToken;
    }
  }

  function getSupabaseClient() {
    return window.supabaseClient || null;
  }

  /** Resuelve con `fallback` si la promesa tarda más de `ms` (CDN bloqueado, red lenta). */
  function withTimeout(promise, ms, fallback) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => finish(fallback), ms);
      promise.then(finish, () => finish(fallback));
    });
  }

  async function getAccessToken() {
    try {
      const demo = window.localStorage.getItem(DEMO_TOKEN_KEY);
      if (demo) return demo;
    } catch (error) {
      /* sin almacenamiento local */
    }

    const client = getSupabaseClient();
    if (!client) return null;

    try {
      // Si Supabase no responde, la página no debe quedarse cargando.
      const result = await withTimeout(client.auth.getSession(), 2500, null);
      if (!result || !result.data || !result.data.session) return null;
      return result.data.session.access_token;
    } catch (error) {
      return null;
    }
  }

  /** Prefija la URL del API solo a los recursos que sirve el backend. */
  function assetUrl(value) {
    const url = String(value || '');
    if (!url) return url;
    if (/^(https?:|data:|blob:)/i.test(url)) return url;
    if (url.startsWith('/api/')) return `${API_URL}${url}`;
    return url;
  }

  const state = {
    user: null,
    cart: null,
    meta: null,
  };

  const moneyFormatter = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  });

  function formatMoney(value) {
    return moneyFormatter.format(Number(value) || 0);
  }

  function toDate(value) {
    if (!value) return null;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return new Date(`${value}T12:00:00`);
    }
    return new Date(value);
  }

  function formatDate(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
    const date = toDate(value);
    if (!date || Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('es-MX', options).format(date);
  }

  function formatSize(size) {
    return String(size);
  }

  const HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
  }

  function debounce(callback, wait = 300) {
    let timer = null;
    return function debounced(...args) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => callback.apply(this, args), wait);
    };
  }

  async function api(path, { method = 'GET', body } = {}) {
    const url = /^https?:\/\//i.test(path) ? path : `${API_URL}${path}`;
    const headers = { 'X-Guest-Token': getGuestToken() };
    if (body) headers['Content-Type'] = 'application/json';

    const token = await getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    }).catch((error) => {
      console.error(
        `[TENZ] No se pudo conectar con el API en ${url}. ` +
          'Verifica que el backend esté corriendo y que la URL de js/config.js sea correcta.',
        error
      );
      const networkError = new Error(
        `No pudimos conectar con el API (${API_URL || 'URL no configurada'}).`
      );
      networkError.cause = error;
      throw networkError;
    });

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const message = (data && data.error) || 'No pudimos completar la operación. Intenta de nuevo.';
      const requestError = new Error(message);
      requestError.status = response.status;
      throw requestError;
    }

    return data;
  }

  function toast(message, tone = 'success', link = null) {
    const region = $('[data-toast-region]');
    if (!region) return;

    const element = document.createElement('div');
    element.className = `toast toast--${tone}`;
    element.setAttribute('role', tone === 'error' ? 'alert' : 'status');

    const text = document.createElement('p');
    text.className = 'toast__message';
    text.textContent = message;
    element.append(text);

    if (link) {
      const anchor = document.createElement('a');
      anchor.className = 'toast__link';
      anchor.href = link.href;
      anchor.textContent = link.label;
      element.append(anchor);
    }

    const close = document.createElement('button');
    close.className = 'toast__close';
    close.type = 'button';
    close.setAttribute('aria-label', 'Cerrar aviso');
    close.textContent = '×';
    element.append(close);

    let removed = false;
    const remove = () => {
      if (removed) return;
      removed = true;
      window.clearTimeout(timer);
      element.classList.remove('is-visible');
      window.setTimeout(() => element.remove(), 300);
    };
    const timer = window.setTimeout(remove, 6000);
    close.addEventListener('click', remove);

    region.append(element);
    window.requestAnimationFrame(() => element.classList.add('is-visible'));
  }

  function showFormError(element, message) {
    if (!element) return;
    element.textContent = message;
    element.hidden = false;
  }

  function hideFormError(element) {
    if (!element) return;
    element.textContent = '';
    element.hidden = true;
  }

  function setButtonBusy(button, busy, busyLabel = 'Procesando…') {
    if (!button) return;
    if (busy) {
      button.dataset.originalLabel = button.textContent;
      button.disabled = true;
      button.textContent = busyLabel;
    } else {
      button.disabled = false;
      button.textContent = button.dataset.originalLabel || button.textContent;
    }
  }

  /* ------------------------------------------------------------------------ */
  /*  Header, tema y navegación                                                */
  /* ------------------------------------------------------------------------ */

  function setupTheme() {
    const root = document.documentElement;
    const buttons = $$('[data-theme-toggle]');

    const sync = () => {
      const dark = root.dataset.theme === 'dark';
      buttons.forEach((button) => {
        button.setAttribute('aria-label', dark ? 'Activar modo claro' : 'Activar modo oscuro');
        button.setAttribute('aria-pressed', String(dark));
      });
    };

    buttons.forEach((button) => {
      button.addEventListener('click', () => {
        const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        root.dataset.theme = nextTheme;
        try {
          window.localStorage.setItem('tenz-theme', nextTheme);
        } catch (error) {
          /* sin almacenamiento: el tema sigue funcionando en esta visita */
        }
        sync();
      });
    });

    sync();
  }

  function setupNav() {
    const header = $('[data-site-header]');
    const toggle = $('[data-nav-toggle]');
    const nav = $('[data-main-nav]');
    if (!header || !toggle || !nav) return;

    const setOpen = (open) => {
      header.classList.toggle('is-open', open);
      document.body.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    };

    toggle.addEventListener('click', () => {
      setOpen(!header.classList.contains('is-open'));
    });

    $$('a', nav).forEach((link) => {
      link.addEventListener('click', () => setOpen(false));
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && header.classList.contains('is-open')) setOpen(false);
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 980) setOpen(false);
    });
  }

  function setupSearch() {
    $$('form[role="search"]').forEach((form) => {
      form.addEventListener('submit', (event) => {
        const input = $('input[name="q"]', form);
        if (!input || !input.value.trim()) {
          event.preventDefault();
          window.location.href = '/catalog.html';
          return;
        }
        input.value = input.value.trim();
      });
    });
  }

  function markActiveNav() {
    if (page !== 'catalog') return;
    const params = new URLSearchParams(window.location.search);
    const category = (params.get('category') || '').toLowerCase();
    const badge = (params.get('badge') || '').toLowerCase();
    const categoryNav = { running: 'running', basketball: 'basketball', lifestyle: 'lifestyle' };

    $$('[data-nav]').forEach((link) => link.removeAttribute('aria-current'));

    let active = null;
    if (category && categoryNav[category]) active = $(`[data-nav="${categoryNav[category]}"]`);
    else if (badge === 'oferta') active = $('[data-nav="sale"]');
    else active = $('[data-nav="catalog"]');

    if (active) active.setAttribute('aria-current', 'page');
  }

  /* ------------------------------------------------------------------------ */
  /*  Sesión y carrito globales                                                */
  /* ------------------------------------------------------------------------ */

  function updateAccountChrome() {
    $$('[data-account-label]').forEach((element) => {
      element.textContent = state.user ? state.user.name.split(' ')[0] : 'Entrar';
    });
    $$('[data-account-link]').forEach((link) => {
      link.setAttribute(
        'title',
        state.user ? `Cuenta de ${state.user.name}` : 'Entrar a tu cuenta'
      );
    });
  }

  async function loadMe() {
    try {
      const data = await api('/api/auth/me');
      state.user = data.user;
      if (!data.user) {
        try {
          window.localStorage.removeItem(DEMO_TOKEN_KEY);
        } catch (error) {
          /* sin almacenamiento local */
        }
      }
    } catch (error) {
      state.user = null;
    }
    updateAccountChrome();
  }

  async function signOut() {
    try {
      window.localStorage.removeItem(DEMO_TOKEN_KEY);
    } catch (error) {
      /* sin almacenamiento local */
    }

    const client = getSupabaseClient();
    if (client) {
      try {
        await client.auth.signOut();
      } catch (error) {
        /* la sesión local ya se limpió */
      }
    }

    state.user = null;
    state.cart = null;
    updateAccountChrome();
    updateCartBadge();
  }

  function updateCartBadge() {
    const count = state.cart ? state.cart.count : 0;
    $$('[data-cart-count]').forEach((element) => {
      element.textContent = count > 9 ? '9+' : String(count);
      element.hidden = count === 0;
    });
    const cartLink = $('.header-cart');
    if (cartLink) {
      const label = count
        ? `Ver carrito, ${count} ${count === 1 ? 'artículo' : 'artículos'}`
        : 'Ver carrito';
      cartLink.setAttribute('aria-label', label);
    }
  }

  async function refreshCart() {
    try {
      state.cart = await api('/api/cart');
    } catch (error) {
      /* si falla, mantenemos lo que ya teníamos */
    }
    updateCartBadge();
    return state.cart;
  }

  /* ------------------------------------------------------------------------ */
  /*  Tarjetas de producto                                                     */
  /* ------------------------------------------------------------------------ */

  /**
   * Vistas disponibles de un producto. Si ya hay fotos en Storage se usan
   * esas; mientras no existan, se generan las tres vistas SVG de respaldo.
   */
  function fallbackArtUrl(productId, view = 'lateral') {
    const base = `${API_URL}/api/products/${encodeURIComponent(productId)}/art.svg`;
    return view && view !== 'lateral' ? `${base}?view=${encodeURIComponent(view)}` : base;
  }

  function isStorageMediaUrl(url) {
    return Boolean(url) && !/\/api\/products\/[^/]+\/art\.svg(?:\?|$)/i.test(String(url));
  }

  function applyMediaImage(img, url, { fallback = '', containerSelector = '[data-media-frame]' } = {}) {
    const src = assetUrl(url);
    if (!img || !src) return;
    const fallbackSrc = assetUrl(fallback);
    if (fallbackSrc && fallbackSrc !== src) {
      img.dataset.fallbackSrc = fallbackSrc;
    } else {
      delete img.dataset.fallbackSrc;
    }
    img.src = src;
    const frame = img.closest(containerSelector) || img.parentElement;
    if (frame) frame.classList.toggle('has-photo', isStorageMediaUrl(src));
  }

  function setupMediaFallback() {
    document.addEventListener(
      'error',
      (event) => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        const fallback = img.dataset.fallbackSrc;
        if (!fallback) return;
        delete img.dataset.fallbackSrc;
        if (img.src !== fallback) img.src = fallback;
        const frame = img.closest('[data-media-frame]') || img.parentElement;
        if (frame) frame.classList.toggle('has-photo', isStorageMediaUrl(fallback));
      },
      true
    );
  }

  function productImages(product) {
    const stored = Array.isArray(product.images)
      ? product.images.filter((image) => image && image.url)
      : [];

    if (stored.length) {
      const seen = new Set();
      return stored
        .filter((image) => {
          const key = `${image.view || ''}:${image.url}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map((image) => ({
          ...image,
          url: assetUrl(image.url),
          fallbackUrl: fallbackArtUrl(product.id, image.view || 'lateral'),
        }));
    }

    return ['lateral', 'top', 'heel'].map((view) => ({
      view,
      url: fallbackArtUrl(product.id, view),
      fallbackUrl: fallbackArtUrl(product.id, view),
      alt: '',
    }));
  }

  function productImage(product, view = 'lateral') {
    const images = productImages(product);
    return (
      images.find((image) => image.view === view) ||
      images[0] ||
      { url: assetUrl(product.art) }
    ).url;
  }

  function badgeMarkup(product) {
    if (!product.badge) return '';
    const tone =
      product.badge === 'Nuevo' ? 'badge--new' : product.badge === 'Oferta' ? 'badge--sale' : 'badge--drop';
    return `<span class="badge ${tone}">${escapeHtml(product.badge)}</span>`;
  }

  function productCard(product) {
    const compare = product.compareAt
      ? `<s class="product-card__compare">${formatMoney(product.compareAt)}</s>`
      : '';
    const lowStock = product.lowStock
      ? '<span class="product-card__low">Últimos pares</span>'
      : '';
    const fallback = fallbackArtUrl(product.id);
    const src = assetUrl(product.art || fallback);
    const hasPhoto = isStorageMediaUrl(src);

    return `
      <article class="product-card">
        <a class="product-card__link" href="/product.html?id=${encodeURIComponent(product.id)}">
          <span class="product-card__media${hasPhoto ? ' has-photo' : ''}" data-media-frame>
            <img src="${escapeHtml(src)}"${hasPhoto ? ` data-fallback-src="${escapeHtml(fallback)}"` : ''} alt="" width="640" height="400" loading="lazy">
            <span class="product-card__badges">${badgeMarkup(product)}</span>
          </span>
          <span class="product-card__body">
            <span class="product-card__meta">${escapeHtml(product.category)} · ${escapeHtml(product.colorway)}</span>
            <span class="product-card__name">${escapeHtml(product.name)}</span>
            <span class="product-card__row">
              <span class="product-card__price">${formatMoney(product.price)}</span>
              ${compare}
            </span>
            ${lowStock}
          </span>
        </a>
      </article>`;
  }

  function starsMarkup(rating) {
    const filled = Math.round(rating);
    const stars = Array.from({ length: 5 }, (_, index) => `
      <svg class="star ${index < filled ? 'is-filled' : ''}" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>
      </svg>`).join('');
    return `<span class="stars" role="img" aria-label="${rating} de 5 estrellas">${stars}</span>`;
  }


  /* ------------------------------------------------------------------------ */
  /*  Arranque compartido                                                      */
  /* ------------------------------------------------------------------------ */

  async function init(pageInit) {
    setupTheme();
    setupNav();
    setupSearch();
    setupMediaFallback();
    markActiveNav();

    await Promise.all([loadMe(), refreshCart()]);

    if (typeof pageInit === 'function') pageInit();
  }

  window.TENZ = {
    $,
    $$,
    page,
    MAX_QTY,
    apiUrl: API_URL,
    state,
    formatMoney,
    formatDate,
    formatSize,
    escapeHtml,
    debounce,
    api,
    assetUrl,
    getGuestToken,
    signOut,
    toast,
    showFormError,
    hideFormError,
    setButtonBusy,
    updateAccountChrome,
    updateCartBadge,
    refreshCart,
    fallbackArtUrl,
    isStorageMediaUrl,
    applyMediaImage,
    productImages,
    productImage,
    productCard,
    starsMarkup,
    init,
  };
})();
