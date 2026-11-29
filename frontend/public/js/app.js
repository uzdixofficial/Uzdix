import { $, $$, html, icon, mount, spinner } from './ui.js';
import { t, pick, lang, setLanguage, translatePage } from './i18n.js';
import { loadCatalog } from './store.js';
import { cartCount, onCartChange, cartPage } from './cart.js';
import { productsPage, productPage, offersPage } from './products.js';
import { homePage } from './home.js';
import { checkoutPage, receiptPage } from './orders.js';
import { trackingPage } from './tracking.js';
import { supportPage, unreadReplies } from './support.js';
import { renderAds } from './advertisements.js';
import { favoritesPage, favoriteCount, onFavoritesChange } from './favorites.js';
import { infoPage } from './info.js';

const ROUTES = [
  { pattern: /^\/?$/, page: homePage, nav: 'home' },
  { pattern: /^\/products$/, page: productsPage, nav: 'products', title: 'products' },
  { pattern: /^\/product\/(\d+)$/, page: productPage, nav: 'products' },
  { pattern: /^\/offers$/, page: offersPage, nav: 'offers', title: 'offers' },
  { pattern: /^\/cart$/, page: cartPage, nav: 'cart', title: 'cart' },
  { pattern: /^\/checkout$/, page: checkoutPage, nav: 'cart', title: 'checkout' },
  { pattern: /^\/order\/([\w-]+)$/, page: receiptPage, nav: 'track', title: 'receipt' },
  { pattern: /^\/track(?:\/([\w-]+))?$/, page: trackingPage, nav: 'track', title: 'track' },
  { pattern: /^\/support$/, page: supportPage, nav: 'support', title: 'support' },
  { pattern: /^\/favorites$/, page: favoritesPage, nav: 'favorites', title: 'favorites' },
  { pattern: /^\/page\/(\w+)$/, page: infoPage, nav: 'page' },
];

const view = $('#view');
const sidebar = $('#sidebar');
const overlay = $('#overlay');
const menuButton = $('#menu-button');

// ───── Sidebar ─────
function setSidebar(open) {
  if (sidebar.classList.contains('open') === open) return;
  sidebar.classList.toggle('open', open);
  overlay.classList.toggle('show', open);
  document.body.classList.toggle('locked', open);
  menuButton.setAttribute('aria-expanded', String(open));
  // `inert` keeps keyboard focus inside whichever layer is active.
  sidebar.inert = !open;
  $$('[data-behind]').forEach((el) => { el.inert = open; });
  if (open) $('#sidebar-close').focus();
  else menuButton.focus({ preventScroll: true });
}
menuButton.addEventListener('click', () => setSidebar(true));
$('#sidebar-close').addEventListener('click', () => setSidebar(false));
overlay.addEventListener('click', () => setSidebar(false));
sidebar.addEventListener('click', (e) => { if (e.target.closest('a')) setSidebar(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setSidebar(false); });

// ───── Theme ─────
let themeTimer;
function drawThemeButton() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const button = $('#theme-button');
  mount(button, icon(dark ? 'sun' : 'moon'));
  button.setAttribute('aria-pressed', String(dark));
}
$('#theme-button').addEventListener('click', () => {
  const root = document.documentElement;
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.classList.add('theming');
  root.dataset.theme = next;
  try { localStorage.setItem('uzdix.theme', next); } catch { /* private mode */ }
  drawThemeButton();
  clearTimeout(themeTimer);
  themeTimer = setTimeout(() => root.classList.remove('theming'), 450);
});

// ───── Chrome shared by every page ─────
function drawCartCount() {
  const count = cartCount();
  const badge = $('#cart-count');
  badge.textContent = count;
  badge.hidden = count === 0;
  $('#cart-link').setAttribute('aria-label', `${t('cart')} (${count})`);
  if (count) { badge.classList.remove('pop'); void badge.offsetWidth; badge.classList.add('pop'); }
}
onCartChange(drawCartCount);

function drawFavoriteCount() {
  const count = favoriteCount();
  const badge = $('#favorites-count');
  badge.textContent = count;
  badge.hidden = count === 0;
  $('#favorites-link').setAttribute('aria-label', `${t('favorites')} (${count})`);
}
onFavoritesChange(drawFavoriteCount);

async function drawUnread() {
  let count = 0;
  try { count = location.hash.startsWith('#/support') ? 0 : await unreadReplies(); } catch { return; }
  const badge = $('#support-unread');
  badge.textContent = count;
  badge.hidden = count === 0;
  menuButton.classList.toggle('has-dot', count > 0);
}

async function drawFooter() {
  try {
    const { settings } = await loadCatalog();
    $('#announcement').textContent = settings.announcement;
    $('#announcement').hidden = !settings.announcement;
    $('#materials-link').hidden = !pick(settings.pages.materials);
    const { contactPhone: phone, contactEmail: email, contactAddress: address, whatsapp } = settings;
    mount($('#contact-list'), [
      phone && html`<li><a href="tel:${phone.replace(/[^\d+]/g, '')}"><bdi dir="ltr">${phone}</bdi></a></li>`,
      email && html`<li><a href="mailto:${email}"><bdi dir="ltr">${email}</bdi></a></li>`,
      whatsapp && html`<li><a href="https://wa.me/${whatsapp}" target="_blank" rel="noopener noreferrer">${t('whatsapp')}</a></li>`,
      address && html`<li><bdi>${lang() === 'en' && address === 'القاهرة، مصر' ? 'Cairo, Egypt' : address}</bdi></li>`,
    ].filter(Boolean));
    drawFavoriteCount();
    mount($('#social-list'), ['instagram', 'facebook', 'tiktok'].filter((k) => settings[k]).map((k) =>
      html`<a class="icon-btn" href="${settings[k]}" target="_blank" rel="noopener noreferrer" aria-label="${k}">${icon(k)}</a>`));
  } catch { /* the page itself reports load errors */ }
}

function drawChrome() {
  translatePage();
  $$('[data-icon]').forEach((el) => mount(el, icon(el.dataset.icon)));
  drawThemeButton();
  drawCartCount();
  drawFavoriteCount();
  drawFooter();
}
$('#language-button').addEventListener('click', () => {
  setLanguage(lang() === 'ar' ? 'en' : 'ar');
  setSidebar(false);
  drawChrome();
  navigate();
});
$('#year').textContent = new Date().getFullYear();
$('.skip').addEventListener('click', (e) => { e.preventDefault(); view.focus(); });

// ───── Router ─────
let cleanup = null;
let visit = 0;

async function navigate() {
  const current = ++visit;
  const [path, search = ''] = location.hash.replace(/^#/, '').split('?');
  const route = ROUTES.find((r) => r.pattern.test(path));
  cleanup?.();
  cleanup = null;
  // A fresh container per visit stops a slow earlier page from drawing over the new one.
  const page = document.createElement('div');
  page.className = 'view-page';
  view.replaceChildren(page);
  setSidebar(false);
  window.scrollTo(0, 0);
  document.title = route?.title ? `${t(route.title)} — Uzdix` : 'Uzdix — Wear Your Identity';
  document.body.dataset.page = route?.nav ?? '';
  $$('[data-nav]').forEach((a) => {
    if (a.dataset.nav === route?.nav) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (!route) {
    mount(page, html`<div class="state"><h1>${t('notFound')}</h1><a class="btn" href="#/">${t('backHome')}</a></div>`);
    return;
  }
  mount(page, spinner(t('loading')));
  try {
    const params = route.pattern.exec(path).slice(1);
    const done = await route.page(page, params, { query: new URLSearchParams(search), renderAds, onRead: drawUnread });
    if (current !== visit) done?.();
    else cleanup = done ?? null;
  } catch (error) {
    console.error(error);
    if (current !== visit) return;
    mount(page, html`<div class="state" role="alert"><h2>${t('loadFailed')}</h2><p>${error.message}</p>
      <div class="actions"><button type="button" class="btn" data-retry>${t('retry')}</button><a class="btn btn-quiet" href="#/">${t('backHome')}</a></div></div>`);
    $('[data-retry]', page).addEventListener('click', navigate);
  }
  drawUnread();
}

// Shared product links look like /p/12; continue as the normal product page.
const shared = /^\/p\/(\d+)$/.exec(location.pathname);
if (shared) history.replaceState(null, '', `/#/product/${shared[1]}`);
window.addEventListener('hashchange', navigate);
setInterval(() => { if (document.visibilityState === 'visible') drawUnread(); }, 20_000);
window.addEventListener('storage', (e) => { if (e.key === 'uzdix.chatSeen') drawUnread(); });
drawChrome();
navigate();
