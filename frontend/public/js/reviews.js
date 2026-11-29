/** Ratings shown to shoppers, and the form for customers whose order arrived. */
import { html, icon, mount, modal, toast, busy, showFormError, $ } from './ui.js';
import { t, pick, dayOnly } from './i18n.js';
import { request, ApiError } from './api.js';

export const stars = (value) => html`<span class="stars" role="img" aria-label="${t('ratingOf', { n: value })}">${[1, 2, 3, 4, 5]
  .map((i) => html`<span class="${value >= i - 0.25 ? 'on' : value >= i - 0.75 ? 'half' : ''}">${icon('star')}</span>`)}</span>`;

// An average of one or two opinions says little, so the summary waits for a few.
const MIN_RATINGS = 3;
export const ratingLine = (product) => (product.rating?.count >= MIN_RATINGS
  ? html`<p class="rating">${stars(product.rating.average)}<strong>${product.rating.average}</strong><span class="muted">(${product.rating.count})</span></p>` : '');

export async function showReviews(container, product) {
  try {
    const { reviews } = await request(`/api/products/${product.id}/reviews`);
    mount(container, html`<h2 class="section-title">${t('reviews')}</h2>
      ${ratingLine(product)}
      ${reviews.length ? html`<ul class="reviews">${reviews.map((r) => html`<li>
        <div class="review-head">${stars(r.rating)}<strong><bdi>${r.author}</bdi></strong><time class="muted">${dayOnly(r.createdAt)}</time></div>
        ${r.body ? html`<p dir="auto">${r.body}</p>` : ''}
        ${r.reply ? html`<div class="review-reply"><strong>${t('storeReply')}</strong><p dir="auto">${r.reply}</p></div>` : ''}
      </li>`)}</ul>` : html`<p class="muted">${t('noReviews')}</p>`}
      <p class="muted">${t('reviewsNote')}</p>`);
  } catch { mount(container, ''); /* the rest of the product page stands on its own */ }
}

/** Buttons for the items of a delivered order that have not been reviewed yet. */
export function reviewPrompt(order) {
  if (order.status !== 'delivered') return '';
  const done = new Set(order.reviewed ?? []);
  const items = [...new Map(order.items.map((i) => [i.productId, i])).values()].filter((i) => !done.has(i.productId));
  if (!items.length) return html`<p class="muted">${t('reviewThanks')}</p>`;
  return html`<section class="review-prompt"><h2>${t('rateTitle')}</h2>
    <ul>${items.map((i) => html`<li><img src="${i.image}" alt=""><strong>${pick(i.name)}</strong>
      <button type="button" class="btn btn-small" data-review="${i.productId}">${icon('star')} ${t('writeReview')}</button></li>`)}</ul></section>`;
}

export function openReviewForm(order, productId, { key, onDone }) {
  const item = order.items.find((i) => i.productId === productId);
  const { element, close } = modal(html`<h2>${pick(item.name)}</h2>
    <form class="review-form" novalidate>
      <fieldset class="star-input"><legend>${t('yourRating')}</legend>
        <div>${[1, 2, 3, 4, 5].map((i) => html`<label><input type="radio" name="rating" value="${i}"><span aria-hidden="true">${icon('star')}</span><span class="sr-only">${t('ratingOf', { n: i })}</span></label>`)}</div></fieldset>
      <label class="field"><span>${t('yourReview')}</span><textarea name="body" rows="4" maxlength="800" dir="auto"></textarea></label>
      ${key ? '' : html`<label class="field"><span>${t('phoneOnOrder')}</span><input name="phone" type="tel" inputmode="tel" dir="ltr" maxlength="20" required></label>`}
      <p class="muted">${t('reviewModeration')}</p>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">${t('sendReview')}</button><button type="button" class="btn btn-quiet" data-close>${t('cancel')}</button></div>
    </form>`);
  const form = $('form', element);
  const paintStars = () => {
    const chosen = Number(form.elements.rating.value);
    form.querySelectorAll('.star-input label').forEach((label, i) => label.classList.toggle('on', i < chosen));
  };
  form.addEventListener('change', paintStars);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    const rating = Number(form.elements.rating.value);
    if (!rating) { showFormError(form, { message: t('errRating') }); return; }
    busy($('[type="submit"]', form), async () => {
      try {
        await request('/api/reviews', { method: 'POST', body: {
          code: order.code, productId, rating, body: form.elements.body.value, receiptKey: key, phone: form.elements.phone?.value,
        } });
        close();
        toast(t('reviewSent'));
        onDone(productId);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        showFormError(form, error);
      }
    });
  });
}
