(() => {
  'use strict';

  const { $, $$, api, assetUrl, state, formatMoney, escapeHtml, formatSize,
    fallbackArtUrl, updateCartBadge, toast, init } = window.TENZ;

  const elements = {
    meta: $('[data-cart-meta]'),
    loading: $('[data-cart-loading]'),
    error: $('[data-cart-error]'),
    errorMessage: $('[data-cart-error-message]'),
    retry: $('[data-cart-retry]'),
    empty: $('[data-cart-empty]'),
    layout: $('[data-cart-layout]'),
    items: $('[data-cart-items]'),
    subtotal: $('[data-cart-subtotal]'),
    shipping: $('[data-cart-shipping]'),
    total: $('[data-cart-total]'),
    shippingMessage: $('[data-cart-shipping-message]'),
    shippingProgress: $('[data-cart-shipping-progress]'),
    checkout: $('[data-cart-checkout]'),
  };

  let cart = null;
  let busy = false;

  function itemMarkup(item) {
    const id = escapeHtml(item.id);
    const name = escapeHtml(item.name);
    const fallback = fallbackArtUrl(item.productId);
    const art = assetUrl(item.art || fallback);
    const productUrl = `/product.html?id=${encodeURIComponent(item.productId)}`;
    return `
      <li class="cart-item" data-item-id="${id}">
        <a class="cart-item__image" href="${productUrl}" data-media-frame>
          <img src="${escapeHtml(art)}" ${art !== fallback ? `data-fallback-src="${escapeHtml(fallback)}"` : ''} alt="${name}" width="150" height="150" loading="lazy">
        </a>
        <div class="cart-item__info">
          <p class="cart-item__category">${escapeHtml(item.category)}</p>
          <h3 class="cart-item__name"><a href="${productUrl}">${name}</a></h3>
          <p class="cart-item__meta">${escapeHtml(item.colorway)} · Talla ${escapeHtml(formatSize(item.size))} MX</p>
          <p class="cart-item__unit-price">${formatMoney(item.price)} por par</p>
          <p class="cart-item__stock">${escapeHtml(item.availableStock)} pares disponibles en esta talla</p>
          <div class="cart-item__actions">
            <div class="qty qty--sm" role="group" aria-label="Cantidad de ${name}">
              <button class="qty__button" type="button" data-action="decrease" aria-label="Disminuir cantidad de ${name}" ${item.qty <= 1 ? 'disabled' : ''}>−</button>
              <span class="qty__value" aria-live="polite">${escapeHtml(item.qty)}</span>
              <button class="qty__button" type="button" data-action="increase" aria-label="Aumentar cantidad de ${name}" ${item.qty >= item.maxQty ? 'disabled' : ''}>+</button>
            </div>
            <button class="cart-item__remove" type="button" data-action="remove" aria-label="Eliminar ${name} del carrito">Eliminar</button>
          </div>
        </div>
        <p class="cart-item__price">${formatMoney(item.lineTotal)}</p>
      </li>`;
  }

  function clearError() {
    elements.error.hidden = true;
    elements.errorMessage.textContent = '';
  }

  function showError(error) {
    elements.errorMessage.textContent = error.message || 'No pudimos consultar el carrito. Intenta de nuevo.';
    elements.error.hidden = false;
  }

  function renderCart(data) {
    if (!data || !Array.isArray(data.items)) throw new Error('No se recibió un carrito válido.');
    cart = data;
    state.cart = data;
    updateCartBadge();

    const empty = cart.items.length === 0;
    elements.loading.hidden = true;
    elements.empty.hidden = !empty;
    elements.layout.hidden = empty;
    elements.meta.textContent = cart.count === 1 ? '1 par en tu carrito.' : `${cart.count} pares en tu carrito.`;
    elements.items.innerHTML = cart.items.map(itemMarkup).join('');

    elements.subtotal.textContent = formatMoney(cart.subtotal);
    elements.shipping.textContent = !empty && cart.shipping === 0 ? 'Gratis' : formatMoney(cart.shipping);
    elements.total.textContent = formatMoney(cart.total);
    const threshold = Math.max(0, Number(cart.freeShippingFrom) || 0);
    elements.shippingProgress.max = threshold || 1;
    elements.shippingProgress.value = threshold ? Math.min(threshold, Math.max(0, cart.subtotal)) : (empty ? 0 : 1);
    elements.shippingMessage.textContent = cart.remainingForFreeShipping > 0
      ? `Te faltan ${formatMoney(cart.remainingForFreeShipping)} para obtener envío gratis.`
      : '¡Tienes envío gratis!';

    elements.checkout.disabled = empty;
  }

  async function loadCart() {
    if (busy) return;
    busy = true;
    clearError();
    elements.loading.hidden = false;
    elements.loading.textContent = 'Cargando carrito…';
    elements.layout.hidden = true;
    elements.empty.hidden = true;
    elements.retry.disabled = true;
    try {
      renderCart(await api('/api/cart'));
    } catch (error) {
      elements.meta.textContent = 'No se pudo consultar tu carrito.';
      showError(error);
    } finally {
      busy = false;
      elements.loading.hidden = true;
      elements.retry.disabled = false;
    }
  }

  async function changeItem(item, action) {
    if (busy) return;
    const qty = item.qty + (action === 'increase' ? 1 : -1);
    if (action !== 'remove' && (qty < 1 || qty > item.maxQty)) return;
    busy = true;
    clearError();
    const buttons = $$('button', elements.items);
    const previous = buttons.map(button => button.disabled);
    buttons.forEach(button => { button.disabled = true; });
    elements.items.setAttribute('aria-busy', 'true');
    try {
      const path = `/api/cart/${encodeURIComponent(item.id)}`;
      const data = await api(path, action === 'remove'
        ? { method: 'DELETE' }
        : { method: 'PATCH', body: { qty } });
      renderCart(data);
      if (action === 'remove') toast('Producto eliminado del carrito.');
      else toast('Cantidad actualizada.');
    } catch (error) {
      showError(error);
      buttons.forEach((button, index) => { button.disabled = previous[index]; });
    } finally {
      busy = false;
      elements.items.removeAttribute('aria-busy');
    }
  }

  function setupCheckout() {
    const dialog = $('#checkout');
    const form = $('#delivery');
    const fields = form.elements;
    const submit = form.querySelector('[type="submit"]');
    const back = $('#back-cart');
    const error = $('#order-error');
    fields.namedItem('name').value = state.user?.name || '';
    fields.email.value = state.user?.email || '';
    back.onclick = () => dialog.close();
    dialog.oncancel = event => {
      if (busy) event.preventDefault();
    };
    elements.checkout.onclick = async () => {
      if (busy || !cart?.items.length) return;
      busy = true;
      clearError();
      elements.checkout.disabled = true;
      elements.checkout.textContent = 'Cargando…';
      try {
        if (fields.state.options.length === 1) {
          const { states } = await api('/api/meta');
          for (const name of states) fields.state.add(new Option(name, name));
        }
        error.hidden = true;
        $('#due').textContent = formatMoney(cart.total);
        dialog.showModal();
      } catch (err) {
        showError(err);
      } finally {
        busy = false;
        elements.checkout.disabled = false;
        elements.checkout.textContent = 'Continuar compra';
      }
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy || !cart?.items.length) return;
      busy = true;
      submit.disabled = back.disabled = true;
      submit.textContent = 'Registrando pedido…';
      error.hidden = true;
      try {
        const body = Object.fromEntries(new FormData(form));
        body.payment = 'cash';
        body.terms = fields.terms.checked;
        body.total = cart.total;
        body.items = cart.items.map(({ id, qty }) => ({ id, qty }));
        const { order } = await api('/api/orders', { method: 'POST', body });
        dialog.close();
        form.reset();
        renderCart({ ...cart, items: [], count: 0, subtotal: 0, shipping: 0, total: 0 });
        elements.empty.hidden = true;
        elements.meta.textContent = 'Tu pedido quedó registrado.';
        $('#order-number').textContent = 'Folio ' + order.id;
        $('#order-total').textContent = 'Pago contra entrega de ' + formatMoney(order.total) + ' MXN';
        $('#receipt').hidden = false;
        $('#receipt').focus();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      } finally {
        busy = false;
        submit.disabled = back.disabled = false;
        submit.textContent = 'Confirmar pedido';
      }
    };
  }

  function initCart() {
    setupCheckout();
    elements.retry.addEventListener('click', loadCart);
    elements.items.addEventListener('click', event => {
      const button = event.target.closest('button[data-action]');
      if (!button || button.disabled || busy || !cart) return;
      const row = button.closest('[data-item-id]');
      if (!row) return;
      const item = cart.items.find(entry => String(entry.id) === row.dataset.itemId);
      if (item) changeItem(item, button.dataset.action);
    });

    if (state.cart) {
      try { renderCart(state.cart); }
      catch (error) { showError(error); elements.loading.hidden = true; }
    } else {
      loadCart();
    }
  }

  init(initCart);
})();
