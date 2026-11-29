import { html, icon, mount, paint, $, busy, showFormError } from './ui.js';
import { t, money, dateTime } from './i18n.js';
import { savedOrders, fetchOrder, receiptKey, orderItemsList, customerBlock, orderTotals } from './orders.js';
import { reviewPrompt, openReviewForm } from './reviews.js';

export const STATUSES = ['received', 'preparing', 'ready', 'out_for_delivery', 'delivered'];
const STEP_ICONS = ['check', 'box', 'bag', 'truck', 'home'];
const CLOSED = ['cancelled', 'returned'];

/** A cancelled or returned order has no journey left to show, only why it stopped. */
const closedNotice = (order) => {
  const entry = [...order.history].reverse().find((h) => h.status === order.status);
  return html`<div class="closed-order" data-status="${order.status}">${icon(order.status === 'cancelled' ? 'ban' : 'swap')}
    <div><strong>${t(`closed_${order.status}`)}</strong>${entry?.note ? html`<p>${t('reason')}: ${entry.note}</p>` : ''}</div></div>`;
};

export function progress(order) {
  const current = STATUSES.indexOf(order.status);
  const reached = (status) => [...order.history].reverse().find((h) => h.status === status)?.createdAt;
  return html`<ol class="progress">${STATUSES.map((status, i) => {
    const kind = i < current || order.status === 'delivered' ? 'done' : i === current ? 'current' : 'next';
    const when = i <= current ? reached(status) : null;
    return html`<li class="${kind}${i === current ? ' is-now' : ''}" ${i === current ? html`aria-current="step"` : ''}>
      <span class="node">${icon(kind === 'done' ? 'check' : STEP_ICONS[i])}</span>
      <div><strong>${t(`s_${status}`)}</strong>
      <small>${i === current ? t('st_current') : t(kind === 'done' ? 'st_done' : 'st_next')}${when ? html` <time>${dateTime(when)}</time>` : ''}</small></div></li>`;
  })}</ol>`;
}

const result = (order) => html`<article class="panel tracking-result">
  <header class="track-head">
    <div><span class="muted">${t('orderId')}</span><strong dir="ltr">${order.code}</strong></div>
    <div><span class="muted">${t('st_current')}</span><strong class="status-now" data-status="${order.status}">${t(`s_${order.status}`)}</strong></div>
  </header>
  ${order.labels.length ? html`<div class="labels">${order.labels.map((l) => html`<span class="badge">${l}</span>`)}</div>` : ''}
  ${CLOSED.includes(order.status) ? closedNotice(order) : progress(order)}
  ${reviewPrompt(order)}
  <h2>${t('updates')}</h2>
  <ul class="timeline">${[...order.history].reverse().map((h) => html`<li>
    <strong>${t(`s_${h.status}`)}</strong>${h.note ? html`<p>${h.note}</p>` : ''}<time class="muted">${dateTime(h.createdAt)}</time></li>`)}</ul>
  <h2>${t('orderSummary')}</h2>
  ${orderItemsList(order)}
  ${orderTotals(order)}
  ${customerBlock(order)}
  <p><a class="btn btn-quiet" href="#/order/${order.code}">${t('receipt')}</a></p>
</article>`;

export async function trackingPage(view, [initial]) {
  const recent = savedOrders().slice(0, 5);
  mount(view, html`<section class="container page narrow">
    <h1>${t('track')}</h1><p class="lead">${t('trackIntro')}</p>
    <form class="track-form" novalidate>
      <input name="code" dir="ltr" autocomplete="off" maxlength="20" placeholder="${t('trackPlaceholder')}" aria-label="${t('orderId')}" value="${initial ?? ''}">
      <button type="submit" class="btn">${t('trackButton')}</button>
      <p class="form-error" role="alert"></p>
    </form>
    ${recent.length ? html`<div class="recent"><span class="muted">${t('recentOrders')}</span>
      ${recent.map((o) => html`<a class="chip" dir="ltr" href="#/track/${o.code}">${o.code}</a>`)}</div>` : ''}
    <div data-result aria-live="polite"></div>
  </section>`);

  const form = $('form', view);
  const output = $('[data-result]', view);
  let shown = '';
  let timer;
  let alive = true;
  let current;
  const sentReviews = new Map();

  const show = async (code, quiet = false) => {
    try {
      const { order } = await fetchOrder(code);
      if (!alive) return;
      current = order;
      // Reviews sent from this page stay hidden even when the order is shown masked.
      if (sentReviews.has(order.code)) order.reviewed = [...(order.reviewed ?? []), ...sentReviews.get(order.code)];
      const signature = JSON.stringify(order);
      if (signature !== shown) {
        shown = signature;
        mount(output, result(order));
        paint(output);
      }
      clearTimeout(timer);
      // Status changes made by the team appear without reloading.
      if (order.status !== 'delivered' && !CLOSED.includes(order.status)) timer = setTimeout(() => show(code, true), 10_000);
    } catch (error) {
      if (!alive) return;
      if (quiet) { timer = setTimeout(() => show(code, true), 20_000); return; }
      shown = '';
      mount(output, '');
      showFormError(form, error);
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    clearTimeout(timer);
    const code = form.code.value.trim().replace(/\s/g, '').toUpperCase();
    if (!code) { showFormError(form, { message: t('enterId') }); return; }
    // Orders placed before the rename keep their "YM-" ids, so a full id is used as typed.
    const normalised = /^[A-Z]{2}-/.test(code) ? code : `UZ-${code.replace(/^UZ/, '')}`;
    history.replaceState(null, '', `#/track/${encodeURIComponent(normalised)}`);
    form.code.value = normalised;
    busy($('button', form), () => show(normalised));
  });

  output.addEventListener('click', (event) => {
    const button = event.target.closest('[data-review]');
    if (!button) return;
    const { code } = current;
    openReviewForm(current, Number(button.dataset.review), {
      key: receiptKey(code),
      onDone: (productId) => {
        sentReviews.set(code, [...(sentReviews.get(code) ?? []), productId]);
        show(code, true);
      },
    });
  });

  if (initial) await show(initial);
  return () => { alive = false; clearTimeout(timer); };
}
