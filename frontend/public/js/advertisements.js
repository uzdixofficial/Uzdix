import { html, icon, mount } from './ui.js';
import { t } from './i18n.js';
import { request } from './api.js';

const KEY = 'uzdix.dismissedAds';
const dismissed = new Set((() => {
  try { return JSON.parse(sessionStorage.getItem(KEY)) ?? []; } catch { return []; }
})());
// An edited advertisement gets a new version, so it is shown again.
const idOf = (ad) => `${ad.id}:${ad.version}`;

export function adMarkup(ad, { preview = false } = {}) {
  const external = /^https?:/.test(ad.link);
  return html`<aside class="ad ad-${ad.placement}${ad.image ? ' has-image' : ''}" data-ad="${preview ? '' : idOf(ad)}">
    <button type="button" class="ad-close" aria-label="${t('adClose')}">${icon('close')}</button>
    ${ad.image ? html`<img class="ad-image" src="${ad.image}" alt="">` : ''}
    <div class="ad-body">
      ${ad.label ? html`<span class="badge">${ad.label}</span>` : ''}
      <h2>${ad.title}</h2>
      ${ad.description ? html`<p>${ad.description}</p>` : ''}
      ${ad.link ? html`<a class="btn btn-small" href="${ad.link}" ${external ? html`target="_blank" rel="noopener noreferrer"` : ''}>${t('adMore')}</a>` : ''}
    </div>
  </aside>`;
}

// A single capturing listener means the close button works wherever an ad is rendered.
// Only the button closes the ad; clicks elsewhere inside it do nothing.
document.addEventListener('click', (event) => {
  const button = event.target.closest('.ad-close');
  const ad = button?.closest('.ad[data-ad]');
  if (!ad?.dataset.ad) return;
  event.preventDefault();
  event.stopPropagation();
  dismissed.add(ad.dataset.ad);
  try { sessionStorage.setItem(KEY, JSON.stringify([...dismissed])); } catch { /* private mode */ }
  ad.remove();
}, true);

let cache = { at: 0, ads: [] };
export async function fetchAds() {
  if (Date.now() - cache.at > 10_000) cache = { at: Date.now(), ads: (await request('/api/ads')).ads };
  return cache.ads.filter((ad) => !dismissed.has(idOf(ad)));
}

/** Renders up to one ad per placement into the container. Ads are optional, so failures are silent. */
export async function renderAds(container, placements) {
  if (!container) return;
  try {
    const ads = await fetchAds();
    const chosen = placements.map((p) => ads.find((ad) => ad.placement === p)).filter(Boolean);
    if (container.isConnected) mount(container, chosen.map((ad) => adMarkup(ad)));
  } catch { /* the page works without ads */ }
}
