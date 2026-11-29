/** About, shipping, returns and privacy pages. Their text is edited from the Founder dashboard. */
import { html, mount, emptyState } from './ui.js';
import { t, pick } from './i18n.js';
import { loadCatalog } from './store.js';

const TITLES = { about: 'pageAbout', shipping: 'pageShipping', returns: 'pageReturns', privacy: 'pagePrivacy', materials: 'pageMaterials' };

export async function infoPage(view, [key]) {
  const { settings } = await loadCatalog();
  const text = Object.hasOwn(TITLES, key) ? pick(settings.pages[key]) : '';
  if (!Object.hasOwn(TITLES, key) || !text) {
    mount(view, emptyState(t('notFound'), '', { href: '#/', label: t('backHome') }));
    return;
  }
  document.title = `${t(TITLES[key])} — Uzdix`;
  mount(view, html`<section class="container page narrow info"><h1>${t(TITLES[key])}</h1>
    <article class="panel prose">${text}</article>
    <p class="actions"><a class="btn btn-quiet" href="#/support">${t('askUs')}</a></p></section>`);
}
