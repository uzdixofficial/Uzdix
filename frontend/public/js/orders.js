import { html, icon, mount, paint, $, storage, randomId, busy, showFormError, toast, emptyState } from './ui.js';
import { t, pick, money, dateTime } from './i18n.js';
import { request, ApiError } from './api.js';
import { state, loadCatalog } from './store.js';
import { cartDetails, clearCart, totalsBlock } from './cart.js';

const ORDERS_KEY = 'uzdix.orders';
export const savedOrders = () => storage.get(ORDERS_KEY, []);
export const receiptKey = (code) => savedOrders().find((o) => o.code === code)?.key;
const rememberOrder = (code, key) =>
  storage.set(ORDERS_KEY, [{ code, key }, ...savedOrders().filter((o) => o.code !== code)].slice(0, 20));

export function fetchOrder(code) {
  const key = receiptKey(code);
  return request(`/api/orders/${encodeURIComponent(code)}`, { headers: key ? { 'X-Receipt-Key': key } : {} });
}

const westernDigits = (s) => s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const checks = {
  name: (v) => (v.trim().length >= 3 ? '' : 'errName'),
  phone: (v) => (/^\+?\d{10,15}$/.test(westernDigits(v).replace(/[\s\-()]/g, '')) ? '' : 'errPhone'),
  governorate: (v) => (v ? '' : 'errGovernorate'),
  address: (v) => (v.trim().length >= 10 ? '' : 'errAddress'),
};

// Typed details survive a language switch or a detour to the cart.
const emptyDraft = () => ({ name: '', phone: '', governorate: '', address: '', notes: '' });
let draft = emptyDraft();
let attempt = { signature: '', id: '' };
/** The accepted discount code, if any. The server prices it again when the order is placed. */
let coupon = null;

export const orderItemsList = (order) => html`<ul class="receipt-items">${order.items.map((i) => html`
  <li><img src="${i.image}" alt="">
    <div><strong>${pick(i.name)}</strong>
      <span class="muted">${t('size')}: ${i.size}</span>
      <span class="muted"><i class="dot" data-color="${i.color.hex}"></i> ${t('color')}: ${pick(i.color.name)}</span>
      <span class="muted">${t('quantity')}: ${i.quantity} × ${money(i.unitPrice)}</span></div>
    <strong>${money(i.lineTotal)}</strong></li>`)}</ul>`;

export const customerBlock = (order) => html`<dl class="facts">
  <div><dt>${t('fullName')}</dt><dd>${order.customer.name}</dd></div>
  <div><dt>${t('phone')}</dt><dd dir="ltr">${order.customer.phone}</dd></div>
  ${order.governorate ? html`<div><dt>${t('governorate')}</dt><dd>${pick(order.governorate)}</dd></div>` : ''}
  ${order.customer.address ? html`<div><dt>${t('address')}</dt><dd>${order.customer.address}</dd></div>` : ''}
  ${order.customer.notes ? html`<div><dt>${t('notes')}</dt><dd>${order.customer.notes}</dd></div>` : ''}
  <div><dt>${t('payment')}</dt><dd>${t('cod')}</dd></div>
  <div><dt>${t('date')}</dt><dd>${dateTime(order.createdAt)}</dd></div>
</dl>${order.masked ? html`<p class="muted">${t('maskedNote')}</p>` : ''}`;

const cartItems = () => cartDetails().lines.map((l) => ({ productId: l.productId, size: l.size, color: l.color, quantity: l.qty }));
const checkCoupon = async (code) => request('/api/coupons/check', { method: 'POST', body: { code, items: cartItems() } });

export const orderTotals = (order) => totalsBlock({
  subtotal: order.subtotal, discount: order.discount, delivery: order.deliveryFee, total: order.total,
});

export async function checkoutPage(view) {
  await loadCatalog({ force: true });
  const cart = cartDetails();
  if (!cart.valid) {
    if (cart.lines.length) location.replace('#/cart');
    else mount(view, emptyState(t('cartEmpty'), t('cartEmptyText'), { href: '#/products', label: t('shopNow') }));
    return;
  }
  // The cart may have changed since the code was entered.
  let couponNote = '';
  if (coupon) {
    try { coupon = await checkCoupon(coupon.code); } catch (error) { coupon = null; couponNote = error.message; }
  }
  const areas = state.settings.governorates;
  if (!areas.some((g) => g.code === draft.governorate)) draft.governorate = '';
  const summary = () => totalsBlock(cartDetails({ governorate: draft.governorate, discount: coupon?.discount ?? 0 }));
  const couponBlock = () => (coupon
    ? html`<p class="coupon-on">${icon('ticket')}<span>${t('couponOn')} <bdi dir="ltr">${coupon.code}</bdi></span>
        <button type="button" class="btn btn-quiet btn-small" data-coupon-remove>${t('remove')}</button></p>`
    : html`<form class="coupon" novalidate><input name="coupon" dir="ltr" maxlength="20" autocomplete="off" placeholder="${t('couponCode')}" aria-label="${t('couponCode')}">
        <button type="submit" class="btn btn-quiet">${t('apply')}</button><p class="form-error" role="alert">${couponNote}</p></form>`);
  const field = (name, label, attrs, area = false) => html`<label class="field"><span>${label}</span>
    ${area ? html`<textarea name="${name}" rows="3" ${attrs}>${draft[name]}</textarea>`
      : html`<input name="${name}" value="${draft[name]}" ${attrs}>`}
    <small class="field-error" data-error="${name}"></small></label>`;

  mount(view, html`<section class="container page">
    <h1>${t('checkout')}</h1>
    <div class="split">
      <form class="panel checkout" novalidate>
        <h2>${t('yourDetails')}</h2>
        ${field('name', t('fullName'), html`autocomplete="name" maxlength="80" required`)}
        ${field('phone', t('phone'), html`type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20" required`)}
        <label class="field"><span>${t('governorate')}</span><select name="governorate" autocomplete="address-level1" required>
          <option value="">${t('chooseGovernorate')}</option>
          ${areas.map((g) => html`<option value="${g.code}" ${g.code === draft.governorate ? 'selected' : ''}>${pick(g)}</option>`)}</select>
          <small class="field-error" data-error="governorate"></small></label>
        ${field('address', t('address'), html`autocomplete="street-address" maxlength="300" required`, true)}
        ${field('notes', t('notes'), html`maxlength="500"`, true)}
        <fieldset><legend>${t('payment')}</legend>
          <label class="pay"><input type="radio" name="payment" checked>${icon('cash')}<span><strong>${t('cod')}</strong><small>${t('codText')}</small></span></label>
        </fieldset>
        <p class="form-error" role="alert"></p>
        <button type="submit" class="btn btn-large btn-block">${t('placeOrder')}</button>
      </form>
      <aside class="panel summary">
        <h2>${t('orderSummary')}</h2>
        <ul class="mini-lines">${cart.lines.map((l) => html`<li>
          <img src="${l.colorData.image || l.product.images[0]}" alt="">
          <div><strong>${pick(l.product.name)}</strong><span class="muted">${l.size}${t('comma')} ${pick(l.colorData.name)}${t('comma')} × ${l.qty}</span></div>
          <span>${money(l.total)}</span></li>`)}</ul>
        <div data-coupon>${couponBlock()}</div>
        <div data-totals aria-live="polite">${summary()}</div>
        <a class="btn btn-quiet btn-block" href="#/cart">${t('cart')}</a>
        <p class="muted"><a href="#/page/returns">${t('pageReturns')}</a></p>
      </aside>
    </div></section>`);
  paint(view);

  const form = $('form.checkout', view);
  const aside = $('.summary', view);
  const redrawSummary = () => {
    mount($('[data-coupon]', aside), couponBlock());
    mount($('[data-totals]', aside), summary());
  };
  aside.addEventListener('submit', (event) => {
    event.preventDefault();
    const box = event.target;
    const code = box.elements.coupon.value.trim();
    if (!code) return;
    busy($('button', box), async () => {
      try {
        coupon = await checkCoupon(code);
        couponNote = '';
        redrawSummary();
        toast(t('couponApplied'));
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        showFormError(box, error);
      }
    });
  });
  aside.addEventListener('click', (event) => {
    if (!event.target.closest('[data-coupon-remove]')) return;
    coupon = null;
    redrawSummary();
  });
  const validate = (name) => {
    const key = checks[name]?.(form.elements[name].value) ?? '';
    $(`[data-error="${name}"]`, form).textContent = key ? t(key) : '';
    form.elements[name].toggleAttribute('aria-invalid', !!key);
    return !key;
  };
  form.addEventListener('input', (e) => {
    if (e.target.name in draft) draft[e.target.name] = e.target.value;
    if (e.target.hasAttribute('aria-invalid')) validate(e.target.name);
  });
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'governorate') return;
    draft.governorate = e.target.value;
    validate('governorate');
    redrawSummary();
  });
  form.addEventListener('focusout', (e) => { if (e.target.value && checks[e.target.name]) validate(e.target.name); });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    const bad = Object.keys(checks).filter((name) => !validate(name));
    if (bad.length) { form.elements[bad[0]].focus(); return; }
    busy($('[type="submit"]', form), async () => {
      const items = cartItems();
      const signature = JSON.stringify([items, draft, coupon?.code]);
      // The same details reuse the same id, so retrying after a network error cannot duplicate the order.
      if (attempt.signature !== signature) attempt = { signature, id: randomId() };
      try {
        const { order, receiptKey: key } = await request('/api/orders', { method: 'POST', body: { customer: draft, items, coupon: coupon?.code, requestId: attempt.id } });
        rememberOrder(order.code, key);
        draft = emptyDraft();
        coupon = null;
        attempt = { signature: '', id: '' };
        location.hash = `#/order/${order.code}?new`;
        clearCart();
        loadCatalog({ force: true }).catch(() => {});
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        showFormError(form, error);
        if (error.code?.startsWith('coupon_')) {
          coupon = null;
          couponNote = error.message;
          redrawSummary();
        }
        if (error.status === 409) toast(error.message, { type: 'error', action: { href: '#/cart', label: t('viewCart') } });
      }
    });
  });
}

export async function receiptPage(view, [code], { query }) {
  const { order } = await fetchOrder(code);
  mount(view, html`<section class="container page narrow">
    ${query.has('new') ? html`<div class="confirmation"><span class="tick">${icon('check')}</span>
      <h1>${t('orderPlaced')}</h1><p>${t('orderPlacedText')}</p></div>` : ''}
    <article class="panel receipt">
      <header class="receipt-head">
        <img src="/assets/images/logo.svg" alt="Uzdix" width="52" height="52">
        <div><h2>${t('receipt')}</h2><p class="muted">${dateTime(order.createdAt)}</p></div>
        <div class="order-id"><span>${t('orderId')}</span><strong dir="ltr" data-code>${order.code}</strong>
          <button type="button" class="btn btn-quiet btn-small" data-copy>${icon('copy')} ${t('copy')}</button></div>
      </header>
      ${orderItemsList(order)}
      ${orderTotals(order)}
      <h3>${t('customer')}</h3>
      ${customerBlock(order)}
    </article>
    <div class="actions no-print">
      <a class="btn" href="#/track/${order.code}">${t('trackThis')}</a>
      <button type="button" class="btn btn-quiet" data-print>${icon('print')} ${t('print')}</button>
      <a class="btn btn-quiet" href="#/products">${t('continueShopping')}</a>
    </div></section>`);
  paint(view);
  $('[data-print]', view).addEventListener('click', () => window.print());
  $('[data-copy]', view).addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(order.code);
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('[data-code]', view));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      document.execCommand('copy');
    }
    toast(t('copied'));
  });
}
