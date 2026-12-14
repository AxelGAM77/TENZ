'use strict';

(() => {
  const { $, api, init, productImages, applyMediaImage, formatMoney, formatSize } = window.TENZ;

  function gallery(product) {
    const images = productImages(product);
    const views = $('#views');
    function select(index) {
      const image = images[index];
      $('#hero').alt = image.alt || product.name + ' · Vista ' + (index + 1);
      applyMediaImage($('#hero'), image.url, { fallback: image.fallbackUrl });
      $('#counter').textContent = (index + 1) + ' / ' + images.length;
      Array.from(views.children).forEach((button, i) => {
        button.setAttribute('aria-pressed', String(index === i));
      });
    }
    images.forEach((image, index) => {
      const button = document.createElement('button');
      button.setAttribute('aria-label', image.alt || 'Vista ' + (index + 1));
      const thumb = new Image();
      thumb.alt = '';
      button.append(thumb);
      applyMediaImage(thumb, image.url, { fallback: image.fallbackUrl });
      button.onclick = () => select(index);
      views.append(button);
    });
    select(Math.max(0, images.findIndex(image => image.primary)));
  }

  function purchase(product) {
    const form = $('#purchase');
    const feedback = $('#feedback');
    const add = $('#add');
    for (const { size, stock } of product.sizes) {
      const label = document.createElement('label');
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'size';
      radio.value = size;
      radio.required = true;
      radio.disabled = stock < 1;
      radio.onchange = () => {
        add.disabled = false;
        feedback.textContent = stock === 1 ? 'Último par en esta talla' : 'Talla disponible';
      };
      label.append(radio, formatSize(size));
      $('#sizes').append(label);
    }
    if (!product.inStock) {
      add.disabled = true;
      add.textContent = 'Agotado';
      return;
    }
    form.onsubmit = async event => {
      event.preventDefault();
      if (add.disabled) return;
      const size = Number(new FormData(form).get('size'));
      add.disabled = true;
      add.textContent = 'Agregando…';
      form.querySelector('fieldset').disabled = true;
      feedback.textContent = 'Agregando al carrito…';
      try {
        const cart = await api('/api/cart', { method: 'POST', body: { productId: product.id, size, qty: 1 } });
        if (!cart?.items?.some(item => item.productId === product.id && item.size === size && item.qty > 0)) {
          throw new Error('No se pudo confirmar el producto. Revisa tu carrito.');
        }
        location.assign('/cart.html');
      } catch (error) {
        feedback.textContent = error.message;
        add.textContent = 'Agregar al carrito';
        add.disabled = false;
        form.querySelector('fieldset').disabled = false;
      }
    };
  }

  init(async () => {
    const id = new URLSearchParams(location.search).get('id');
    if (!id) {
      location.replace('/catalog.html');
      return;
    }
    try {
      const { product } = await api('/api/products/' + encodeURIComponent(id));
      document.title = product.name + ' — TENZ';
      $('#model').textContent = product.name;
      for (const key of ['name', 'category', 'colorway', 'description', 'story']) {
        $('#' + key).textContent = product[key];
      }
      $('#price').textContent = formatMoney(product.price);
      if (product.compareAt) $('#compare').textContent = formatMoney(product.compareAt);
      $('#specs').hidden = !product.story && !product.specs.length;
      for (const { label, value } of product.specs) {
        const term = document.createElement('dt');
        const definition = document.createElement('dd');
        term.textContent = label;
        definition.textContent = value;
        $('#specs dl').append(term, definition);
      }
      gallery(product);
      purchase(product);
      $('#status').hidden = true;
      $('#detail').hidden = false;
    } catch (error) {
      $('#status').textContent = error.status === 404
        ? 'No encontramos ese modelo. Vuelve al catálogo para elegir otro.'
        : 'No se pudo cargar el modelo. Recarga la página para volver a intentarlo.';
    }
  });
})();
