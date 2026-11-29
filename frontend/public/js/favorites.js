/** Saved products, kept in this browser only. */
import { html, icon, mount, paint, storage, emptyState, toast, $ } from './ui.js';
import { t } from './i18n.js';
import { state, loadCatalog } from './store.js';
import { productGrid, bindProductActions } from './products.js';

const KEY = 'uzdix.favorites';
const listeners = new Set();
const read = () => {
  const ids = storage.get(KEY, []);
  return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
};

export const isFavorite = (id) => read().includes(id);
export const favoriteCount = () => (state.settings ? read().filter((id) => state.products.some((p) => p.id === id)).length : read().length);
export const onFavoritesChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export const heartButton = (id) => html`<button type="button" class="heart" data-favorite="${id}" aria-pressed="${isFavorite(id)}"
  aria-label="${t('favorite')}" title="${t('favorite')}">${icon('heart')}</button>`;

function toggle(id) {
  const ids = read();
  const saved = !ids.includes(id);
  storage.set(KEY, saved ? [id, ...ids] : ids.filter((other) => other !== id));
  document.querySelectorAll(`[data-favorite="${id}"]`).forEach((b) => b.setAttribute('aria-pressed', String(saved)));
  toast(t(saved ? 'favoriteAdded' : 'favoriteRemoved'), saved ? { action: { href: '#/favorites', label: t('favorites') } } : {});
  listeners.forEach((fn) => fn());
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-favorite]');
  if (button) toggle(Number(button.dataset.favorite));
});
window.addEventListener('storage', (event) => { if (event.key === KEY) listeners.forEach((fn) => fn()); });

export async function favoritesPage(view) {
  await loadCatalog();
  const draw = () => {
    const list = read().map((id) => state.products.find((p) => p.id === id)).filter(Boolean);
    mount(view, list.length
      ? html`<section class="container page"><h1>${t('favorites')}</h1><p class="muted">${t('favoritesNote')}</p>${productGrid(list)}</section>`
      : emptyState(t('noFavorites'), t('noFavoritesText'), { href: '#/products', label: t('shopNow') }));
    paint(view);
  };
  draw();
  const unbind = bindProductActions(view);
  const unsubscribe = onFavoritesChange(draw);
  return () => { unbind(); unsubscribe(); };
}
