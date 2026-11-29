import { html, icon, mount, paint, $, $$, raw } from './ui.js';
import { t, pick } from './i18n.js';
import { state, loadCatalog, colorInStock } from './store.js';
import { productGrid, bindProductActions } from './products.js';
import { renderAds } from './advertisements.js';
import { hoodieSVG } from './art.js';

/** Colours offered in the hero come from real products, so each one leads to something buyable. */
function heroChoices() {
  const seen = new Map();
  for (const product of [...state.products].sort((a, b) => b.featured - a.featured || b.sold - a.sold)) {
    for (const color of product.colors) {
      if (colorInStock(product, color.name.en) && !seen.has(color.hex) && seen.size < 6) seen.set(color.hex, { ...color, product });
    }
  }
  return [...seen.values()];
}

const section = (title, products) => (products.length ? html`<section class="container block">
  <div class="block-head"><h2>${title}</h2><a href="#/products">${t('viewAll')}</a></div>
  ${productGrid(products)}</section>` : '');

const LIGHT_COLORS = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 165;
};
const drawing = (hex) => raw(hoodieSVG({ color: hex, accent: LIGHT_COLORS(hex) ? '#16161a' : '#f4f4f2', label: 'Uzdix hoodie' }));

export async function homePage(view) {
  await loadCatalog();
  const choices = heroChoices();
  const first = choices[0];
  const featured = state.products.filter((p) => p.featured).slice(0, 4);
  const best = [...state.products].sort((a, b) => b.sold - a.sold).filter((p) => p.sold > 0).slice(0, 4);
  const offers = state.products.filter((p) => p.discount > 0 && p.stock > 0).sort((a, b) => b.discount - a.discount).slice(0, 4);

  mount(view, html`
    <div class="container" data-ads-top></div>
    <section class="hero container">
      <div class="hero-copy">
        <p class="slogan" lang="en" dir="ltr">WEAR YOUR IDENTITY</p>
        <h1>${t('heroTitle')}</h1>
        <p class="lead">${t('heroText')}</p>
        <div class="actions">
          <a class="btn btn-large" href="#/products">${t('shopNow')}</a>
          <a class="btn btn-large btn-quiet" href="#/offers">${t('seeOffers')}</a>
        </div>
      </div>
      <div class="stage" data-color="${first?.hex ?? '#2f45c5'}">
        <div class="stage-art" data-art>${drawing(first?.hex ?? '#2f45c5')}</div>
        ${first ? html`<div class="stage-picker">
          <span>${t('pickColor')}</span>
          <div class="swatches" role="group" aria-label="${t('pickColor')}">
            ${choices.map((c, i) => html`<button type="button" class="swatch swatch-large" data-color="${c.hex}" data-hero="${i}" aria-pressed="${i === 0}" aria-label="${pick(c.name)}" title="${pick(c.name)}"></button>`)}
          </div>
          <a data-hero-link href="#/product/${first.product.id}"><strong data-hero-name>${pick(first.product.name)}</strong><span>${t('viewThis')}</span></a>
        </div>` : ''}
      </div>
    </section>
    ${section(t('featured'), featured)}
    <div class="container" data-ads-middle></div>
    ${section(t('bestSellers'), best)}
    ${section(t('specialOffers'), offers)}
    <section class="identity">
      <div class="container identity-inner">
        <img src="/assets/images/logo.svg" alt="Uzdix" width="140" height="140">
        <div><h2>${t('identityTitle')}</h2><p>${t('identityText')}</p>
        <p class="slogan" lang="en" dir="ltr">WEAR YOUR IDENTITY</p></div>
      </div>
    </section>
    <section class="container block">
      <div class="block-head"><h2>${t('benefitsTitle')}</h2></div>
      <ul class="benefits">${[['cash', 'b1'], ['truck', 'b2'], ['shirt', 'b3'], ['chat', 'b4']].map(([i, k]) => html`
        <li>${icon(i)}<h3>${t(k)}</h3><p>${t(`${k}t`)}</p></li>`)}</ul>
    </section>
    <div data-ads-floating></div>`);
  paint(view);
  renderAds($('[data-ads-top]', view), ['top']);
  renderAds($('[data-ads-middle]', view), ['middle']);
  const floating = setTimeout(() => renderAds($('[data-ads-floating]', view), ['floating']), 1500);

  const onClick = (event) => {
    const swatch = event.target.closest('[data-hero]');
    if (!swatch) return;
    const choice = choices[Number(swatch.dataset.hero)];
    $$('[data-hero]', view).forEach((b) => b.setAttribute('aria-pressed', String(b === swatch)));
    $('.stage', view).style.setProperty('--swatch', choice.hex);
    const art = $('[data-art]', view);
    mount(art, drawing(choice.hex));
    art.classList.remove('swap');
    void art.offsetWidth;
    art.classList.add('swap');
    $('[data-hero-link]', view).href = `#/product/${choice.product.id}`;
    $('[data-hero-name]', view).textContent = pick(choice.product.name);
  };
  view.addEventListener('click', onClick);
  const unbind = bindProductActions(view);
  return () => { clearTimeout(floating); unbind(); view.removeEventListener('click', onClick); };
}
