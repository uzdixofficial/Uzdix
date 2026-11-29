import { html, icon, mount, paint, $, $$, emptyState, toast } from './ui.js';
import { t, pick, money } from './i18n.js';
import { state, loadCatalog, findProduct, variantStock, colorInStock, defaultColor } from './store.js';
import { addToCart } from './cart.js';
import { heartButton } from './favorites.js';
import { ratingLine, showReviews } from './reviews.js';
import { openSizeGuide, openStockRequest, shareProduct } from './product-extras.js';

const stockBadge = (p) => {
  if (p.stock === 0) return html`<span class="stock out">${t('soldOut')}</span>`;
  if (p.stock <= 5) return html`<span class="stock low">${t('lowStock', { n: p.stock })}</span>`;
  return html`<span class="stock">${t('inStock')}</span>`;
};

const priceBlock = (p) => html`<p class="price">
  <strong>${money(p.finalPrice)}</strong>${p.salePrice !== null ? html`<s>${money(p.price)}</s>` : ''}</p>`;

const badges = (p) => html`<div class="badges">
  ${p.discount ? html`<span class="badge badge-sale">${t('off', { n: p.discount })}</span>` : ''}
  ${p.offerLabel ? html`<span class="badge">${p.offerLabel}</span>` : ''}</div>`;

const options = (p) => {
  const chosen = defaultColor(p);
  return html`
  <div class="swatches" role="group" aria-label="${t('color')}">
    ${p.colors.map((c) => html`<button type="button" class="swatch${colorInStock(p, c.name.en) ? '' : ' is-empty'}" data-color="${c.hex}" data-pick="color" data-value="${c.name.en}"
      data-image="${c.image || p.images[0]}" data-name="${pick(c.name)}" aria-pressed="${c === chosen}" aria-label="${pick(c.name)}" title="${pick(c.name)}"></button>`)}
  </div>
  <div class="sizes" role="group" aria-label="${t('size')}">
    ${p.sizes.map((s) => html`<button type="button" class="size" data-pick="size" data-value="${s}" aria-pressed="false" ${variantStock(p, chosen.name.en, s) ? '' : 'disabled'}>${s}</button>`)}
  </div>
  <p class="variant-note" data-variant-note aria-live="polite">${p.stock && !colorInStock(p, chosen.name.en) ? t('colorOut') : ''}</p>`;
};

/** Enables only the sizes in stock for the chosen colour and limits the quantity to what is left. */
function refreshOptions(scope, product) {
  const color = $('[data-pick="color"][aria-pressed="true"]', scope)?.dataset.value;
  $$('[data-pick="size"]', scope).forEach((button) => {
    button.disabled = variantStock(product, color, button.dataset.value) === 0;
    if (button.disabled) button.setAttribute('aria-pressed', 'false');
  });
  const size = $('[data-pick="size"][aria-pressed="true"]', scope)?.dataset.value;
  const left = size ? variantStock(product, color, size) : 0;
  const available = colorInStock(product, color);
  $('[data-variant-note]', scope).textContent = !available ? (product.stock ? t('colorOut') : '')
    : size && left <= 3 ? t('lowStock', { n: left }) : '';
  const notify = $('[data-notify]', scope);
  if (notify) notify.hidden = !product.sizes.some((s) => variantStock(product, color, s) === 0);
  const add = $('[data-add]', scope);
  add.disabled = !available;
  add.textContent = available ? t('addToCart') : t('soldOut');
  const quantity = $('[data-qty]', scope);
  if (quantity) {
    const max = size ? left : 10;
    const kept = Math.min(Number(quantity.value) || 1, Math.max(max, 1));
    mount(quantity, Array.from({ length: Math.max(max, 1) }, (_, i) => html`<option>${i + 1}</option>`));
    quantity.value = String(kept);
    quantity.disabled = !available;
  }
}

export const productCard = (p) => html`<article class="card" data-product="${p.id}">
  ${heartButton(p.id)}
  <a class="card-media" href="#/product/${p.id}">
    <img src="${defaultColor(p).image || p.images[0]}" alt="${pick(p.name)}" loading="lazy" data-main>
    ${badges(p)}
  </a>
  <div class="card-body">
    <h3><a href="#/product/${p.id}">${pick(p.name)}</a></h3>
    ${ratingLine(p)}
    <p class="card-text">${pick(p.description)}</p>
    <div class="card-meta">${priceBlock(p)}${stockBadge(p)}</div>
    ${options(p)}
    <div class="card-actions">
      <button type="button" class="btn" data-add ${colorInStock(p, defaultColor(p).name.en) ? '' : 'disabled'}>${colorInStock(p, defaultColor(p).name.en) ? t('addToCart') : t('soldOut')}</button>
      <a class="btn btn-quiet" href="#/product/${p.id}">${t('details')}</a>
    </div>
  </div>
</article>`;

export const productGrid = (products) => html`<div class="grid">${products.map(productCard)}</div>`;

/** One delegated listener handles colour, size and add-to-cart for every card and the detail page. */
export function bindProductActions(root) {
  const handler = (event) => {
    const scope = event.target.closest('[data-product]');
    if (!scope) return;
    const choice = event.target.closest('[data-pick]');
    if (choice) {
      $$(`[data-pick="${choice.dataset.pick}"]`, scope).forEach((b) => b.setAttribute('aria-pressed', String(b === choice)));
      if (choice.dataset.image) $('[data-main]', scope).src = choice.dataset.image;
      if (choice.dataset.pick === 'size') $('.sizes', scope).classList.remove('needs-choice');
      const label = $('[data-color-name]', scope);
      if (label && choice.dataset.pick === 'color') label.textContent = choice.dataset.name;
      refreshOptions(scope, findProduct(scope.dataset.product));
      return;
    }
    const add = event.target.closest('[data-add]');
    if (!add) return;
    const product = findProduct(scope.dataset.product);
    const size = $('[data-pick="size"][aria-pressed="true"]', scope)?.dataset.value;
    const color = $('[data-pick="color"][aria-pressed="true"]', scope)?.dataset.value;
    if (!size) {
      const group = $('.sizes', scope);
      group.classList.remove('needs-choice');
      void group.offsetWidth; // restart the shake animation
      group.classList.add('needs-choice');
      toast(t('chooseSize'), { type: 'error' });
      return;
    }
    addToCart(product, size, color, Number($('[data-qty]', scope)?.value ?? 1));
  };
  root.addEventListener('click', handler);
  return () => root.removeEventListener('click', handler);
}

const filters = { q: '', size: '', sort: 'new', available: false };

const sorters = {
  new: (a, b) => b.id - a.id,
  best: (a, b) => b.sold - a.sold,
  low: (a, b) => a.finalPrice - b.finalPrice,
  high: (a, b) => b.finalPrice - a.finalPrice,
  off: (a, b) => b.discount - a.discount,
};

export async function productsPage(view) {
  await loadCatalog();
  const sizes = [...new Set(state.products.flatMap((p) => p.sizes))];
  const option = (value, label, selected) => html`<option value="${value}" ${value === selected ? 'selected' : ''}>${label}</option>`;
  mount(view, html`<section class="container page">
    <h1>${t('products')}</h1>
    <form class="filters" role="search">
      <label class="search">${icon('search')}<input type="search" name="q" value="${filters.q}" placeholder="${t('searchProducts')}" aria-label="${t('searchProducts')}"></label>
      <select name="size" aria-label="${t('size')}">${option('', t('allSizes'), filters.size)}${sizes.map((s) => option(s, s, filters.size))}</select>
      <select name="sort" aria-label="${t('sort')}">${[['new', 'sortNew'], ['best', 'sortBest'], ['low', 'sortLow'], ['high', 'sortHigh'], ['off', 'sortOff']].map(([v, k]) => option(v, t(k), filters.sort))}</select>
      <label class="check"><input type="checkbox" name="available" ${filters.available ? 'checked' : ''}> ${t('inStockOnly')}</label>
    </form>
    <p class="muted" data-count aria-live="polite"></p>
    <div data-results></div>
  </section>`);

  const form = $('.filters', view);
  const draw = () => {
    const q = filters.q.trim().toLowerCase();
    const list = state.products
      .filter((p) => !q || `${p.name.ar} ${p.name.en} ${p.description.ar} ${p.description.en}`.toLowerCase().includes(q))
      .filter((p) => !filters.size || p.sizes.includes(filters.size))
      .filter((p) => !filters.available || p.variants.some((v) => v.quantity > 0 && (!filters.size || v.size === filters.size)))
      .sort(sorters[filters.sort]);
    $('[data-count]', view).textContent = `${list.length} ${t('count')}`;
    mount($('[data-results]', view), list.length ? productGrid(list) : html`<div class="state"><h2>${t('noResults')}</h2><p>${t('noResultsText')}</p>
      <button type="button" class="btn" data-clear>${t('clearFilters')}</button></div>`);
    paint(view);
  };
  form.addEventListener('input', () => {
    Object.assign(filters, { q: form.q.value, size: form.size.value, sort: form.sort.value, available: form.available.checked });
    draw();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('[data-results]', view).addEventListener('click', (event) => {
    if (!event.target.closest('[data-clear]')) return;
    Object.assign(filters, { q: '', size: '', sort: 'new', available: false });
    form.reset();
    form.q.value = '';
    form.size.value = '';
    form.sort.value = 'new';
    form.available.checked = false;
    draw();
  });
  draw();
  return bindProductActions(view);
}

export async function offersPage(view, _params, { renderAds }) {
  await loadCatalog();
  const list = state.products.filter((p) => p.discount > 0 || p.offerLabel).sort(sorters.off);
  mount(view, html`<section class="container page">
    <h1>${t('offers')}</h1><p class="lead">${t('offersIntro')}</p>
    <div data-ads></div>
    ${list.length ? productGrid(list) : emptyState(t('noOffers'), t('noOffersText'), { href: '#/products', label: t('products') })}
  </section>`);
  paint(view);
  renderAds($('[data-ads]', view), ['top', 'middle']);
  return bindProductActions(view);
}

export async function productPage(view, [id]) {
  await loadCatalog({ force: true });
  const p = findProduct(id);
  if (!p) {
    mount(view, emptyState(t('notFound'), '', { href: '#/products', label: t('backProducts') }));
    return undefined;
  }
  const gallery = [...new Set([...p.images, ...p.colors.map((c) => c.image).filter(Boolean)])];
  const related = state.products.filter((o) => o.id !== p.id).sort(sorters.best).slice(0, 4);
  document.title = `${pick(p.name)} — Uzdix`;
  mount(view, html`<section class="container page">
    <a class="back" href="#/products">${t('backProducts')}</a>
    <div class="detail" data-product="${p.id}">
      <div class="gallery">
        <div class="gallery-main"><img src="${defaultColor(p).image || p.images[0]}" alt="${pick(p.name)}" data-main>${badges(p)}</div>
        ${gallery.length > 1 ? html`<div class="thumbs">${gallery.map((src, i) => html`<button type="button" data-thumb="${src}" aria-label="${i + 1}"><img src="${src}" alt=""></button>`)}</div>` : ''}
      </div>
      <div class="detail-info">
        <div class="detail-title"><h1>${pick(p.name)}</h1>${heartButton(p.id)}
          <button type="button" class="icon-btn" data-share aria-label="${t('share')}" title="${t('share')}">${icon('share')}</button></div>
        ${ratingLine(p)}
        <div class="card-meta">${priceBlock(p)}${stockBadge(p)}</div>
        <p class="lead">${pick(p.description)}</p>
        <div class="options-head"><p class="field-title">${t('color')}: <span data-color-name>${pick(defaultColor(p).name)}</span></p>
          ${state.settings.sizeGuide ? html`<button type="button" class="link-btn" data-size-guide>${icon('ruler')} ${t('sizeGuide')}</button>` : ''}</div>
        ${options(p)}
        <button type="button" class="link-btn" data-notify hidden>${icon('bell')} ${t('notifyLink')}</button>
        <div class="buy">
          <label class="qty">${t('quantity')}<select data-qty><option>1</option></select></label>
          <button type="button" class="btn btn-large" data-add>${t('addToCart')}</button>
        </div>
        ${pick(state.settings.pages.materials) ? html`<details class="materials"><summary>${t('pageMaterials')}</summary>
          <p class="prose">${pick(state.settings.pages.materials)}</p></details>` : ''}
        <ul class="assurances"><li>${icon('cash')}<span>${t('b1t')}</span></li><li>${icon('truck')}<span>${t('b2t')}</span></li>
          <li>${icon('swap')}<span><a href="#/page/returns">${t('pageReturns')}</a></span></li></ul>
      </div>
    </div>
    <div data-reviews></div>
    ${related.length ? html`<h2 class="section-title">${t('related')}</h2>${productGrid(related)}` : ''}
  </section>`);
  paint(view);
  refreshOptions($('.detail', view), p);
  showReviews($('[data-reviews]', view), p);
  const onThumb = (event) => {
    const thumb = event.target.closest('[data-thumb]');
    if (thumb) $('.detail [data-main]', view).src = thumb.dataset.thumb;
    if (event.target.closest('[data-share]')) shareProduct(p);
    if (event.target.closest('[data-size-guide]')) openSizeGuide();
    if (event.target.closest('[data-notify]')) openStockRequest(p, $('.detail [data-pick="color"][aria-pressed="true"]', view).dataset.value);
  };
  view.addEventListener('click', onThumb);
  const unbind = bindProductActions(view);
  return () => { unbind(); view.removeEventListener('click', onThumb); };
}
