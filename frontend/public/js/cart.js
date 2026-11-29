import { html, icon, mount, storage, paint, toast, emptyState, busy, showFormError, $ } from './ui.js';
import { t, pick, money } from './i18n.js';
import { state, findProduct, loadCatalog, variantStock, colorInStock } from './store.js';
import { request, ApiError } from './api.js';

const KEY = 'uzdix.cart';
const MAX_PER_LINE = 10;
const listeners = new Set();

const read = () => {
  const items = storage.get(KEY, []);
  return Array.isArray(items) ? items.filter((i) => i && Number.isInteger(i.productId) && i.qty > 0) : [];
};
let items = read();
/** The accepted discount code, shared by the cart and checkout. The server prices it again with the order. */
let coupon = null;
let couponNote = '';
let couponCheck = 0;

function save() {
  storage.set(KEY, items);
  listeners.forEach((fn) => fn());
}
window.addEventListener('storage', (event) => {
  if (event.key === KEY) { items = read(); listeners.forEach((fn) => fn()); }
});

export const onCartChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const cartCount = () => items.reduce((sum, i) => sum + i.qty, 0);
export const clearCart = () => { items = []; coupon = null; couponNote = ''; save(); };

const same = (a, b) => a.productId === b.productId && a.size === b.size && a.color === b.color;
const inCart = (line) => items.filter((i) => same(i, line)).reduce((s, i) => s + i.qty, 0);
/** How many more units of this colour and size the cart may take. */
const allowed = (product, color, size) =>
  Math.max(variantStock(product, color, size) - inCart({ productId: product.id, color, size }), 0);

export function addToCart(product, size, color, qty = 1) {
  const line = items.find((i) => same(i, { productId: product.id, size, color }));
  const amount = Math.min(qty, allowed(product, color, size), MAX_PER_LINE - (line?.qty ?? 0));
  if (amount <= 0) { toast(t('maxReached'), { type: 'error' }); return false; }
  if (line) line.qty += amount;
  else items.push({ productId: product.id, size, color, qty: amount });
  save();
  toast(`${t('added')}: ${pick(product.name)} (${size})`, { action: { href: '#/cart', label: t('viewCart') } });
  return true;
}

/** Cart lines joined with current product data, flagging anything that can no longer be ordered. */
/** The delivery fee in pounds, or null while it still depends on a governorate not chosen yet. */
function deliveryFor(subtotal, area) {
  const { freeDeliveryFrom = 0, governorates = [], deliveryFee = 0 } = state.settings ?? {};
  if (freeDeliveryFrom > 0 && subtotal >= freeDeliveryFrom) return 0;
  const chosen = governorates.find((g) => g.code === area);
  if (chosen) return chosen.fee;
  const fees = new Set(governorates.map((g) => g.fee));
  return fees.size > 1 ? null : [...fees][0] ?? deliveryFee;
}

export function cartDetails({ governorate = '', discount = 0 } = {}) {
  const lines = items.map((item, index) => {
    const product = findProduct(item.productId);
    const color = product?.colors.find((c) => c.name.en === item.color);
    const ok = !!color && product.sizes.includes(item.size) && item.qty <= variantStock(product, item.color, item.size);
    return { ...item, index, product, colorData: color, ok, total: product ? Math.round(product.finalPrice * 100) * item.qty / 100 : 0 };
  });
  const cents = lines.reduce((sum, l) => sum + Math.round(l.total * 100), 0);
  const subtotal = cents / 100;
  const delivery = lines.length ? deliveryFor(subtotal, governorate) : 0;
  const total = (cents - Math.round(discount * 100) + Math.round((delivery ?? 0) * 100)) / 100;
  return { lines, subtotal, discount, delivery, total, valid: lines.length > 0 && lines.every((l) => l.ok) };
}

export const cartItems = () => cartDetails().lines.map((l) => ({ productId: l.productId, size: l.size, color: l.color, quantity: l.qty }));
export const appliedCoupon = () => coupon;
const checkCoupon = (code) => request('/api/coupons/check', { method: 'POST', body: { code, items: cartItems() } });

export function dropCoupon(note = '') {
  couponCheck += 1;
  coupon = null;
  couponNote = note;
}

/** Prices the code again after the cart changed. A slower, older answer is ignored. */
export async function refreshCoupon() {
  if (!coupon || !items.length) return;
  couponCheck += 1;
  const mine = couponCheck;
  try {
    const result = await checkCoupon(coupon.code);
    if (mine === couponCheck) coupon = result;
  } catch (error) {
    if (mine === couponCheck) dropCoupon(error.message);
  }
}

export const couponBlock = () => (coupon
  ? html`<p class="coupon-on">${icon('ticket')}<span>${t('couponOn')} <bdi dir="ltr">${coupon.code}</bdi></span>
      <button type="button" class="btn btn-quiet btn-small" data-coupon-remove>${t('remove')}</button></p>`
  : html`<form class="coupon" novalidate><input name="coupon" dir="ltr" maxlength="20" autocomplete="off" placeholder="${t('couponCode')}" aria-label="${t('couponCode')}">
      <button type="submit" class="btn btn-quiet">${t('apply')}</button><p class="form-error" role="alert">${couponNote}</p></form>`);

export function submitCoupon(form, redraw) {
  const code = form.elements.coupon.value.trim();
  if (!code) return;
  busy($('button', form), async () => {
    couponCheck += 1;
    try {
      coupon = await checkCoupon(code);
      couponNote = '';
      redraw();
      toast(t('couponApplied'));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      showFormError(form, error);
    }
  });
}

export function totalsBlock({ subtotal, discount = 0, delivery, total }) {
  return html`<dl class="totals">
    <div><dt>${t('subtotal')}</dt><dd data-subtotal>${money(subtotal)}</dd></div>
    ${discount ? html`<div class="saving"><dt>${t('discount')}</dt><dd data-discount><bdi dir="ltr">− </bdi>${money(discount)}</dd></div>` : ''}
    <div><dt>${t('delivery')}</dt><dd data-delivery>${delivery === null ? t('byArea') : delivery ? money(delivery) : t('free')}</dd></div>
    <div class="grand"><dt>${delivery === null ? t('totalBeforeDelivery') : t('total')}</dt><dd data-total>${money(total)}</dd></div>
  </dl>`;
}

function updateLine(index, changes) {
  const line = items[index];
  if (!line) return;
  Object.assign(line, changes);
  // Changing size or colour can make two lines identical: merge them.
  const twin = items.findIndex((other, i) => i !== index && same(other, line));
  if (twin >= 0) {
    line.qty = Math.min(line.qty + items[twin].qty, MAX_PER_LINE);
    items.splice(twin, 1);
  }
  if (line.qty < 1) items.splice(items.indexOf(line), 1);
  save();
}

export async function cartPage(view) {
  await loadCatalog({ force: true });
  await refreshCoupon();
  const draw = () => {
    const cart = cartDetails({ discount: coupon?.discount ?? 0 });
    if (!cart.lines.length) {
      mount(view, emptyState(t('cartEmpty'), t('cartEmptyText'), { href: '#/products', label: t('shopNow') }));
      return;
    }
    const freeFrom = state.settings.freeDeliveryFrom;
    const focused = document.activeElement?.dataset?.focus;
    mount(view, html`<section class="container page">
      <h1>${t('cart')}</h1>
      <div class="split">
        <ul class="lines">${cart.lines.map((line) => (line.product ? html`
          <li class="line${line.ok ? '' : ' is-bad'}" data-index="${line.index}">
            <a class="thumb" href="#/product/${line.productId}"><img src="${line.colorData?.image || line.product.images[0]}" alt=""></a>
            <div class="line-body">
              <a class="line-name" href="#/product/${line.productId}">${pick(line.product.name)}</a>
              <span class="muted">${money(line.product.finalPrice)}</span>
              <div class="line-options">
                <label>${t('size')}<select data-field="size" data-focus="size${line.index}">
                  ${line.product.sizes.map((s) => html`<option value="${s}" ${s === line.size ? 'selected' : variantStock(line.product, line.color, s) ? '' : 'disabled'}>${s}</option>`)}</select></label>
                <label>${t('color')}<select data-field="color" data-focus="color${line.index}">
                  ${line.product.colors.map((c) => html`<option value="${c.name.en}" ${c.name.en === line.color ? 'selected' : colorInStock(line.product, c.name.en) ? '' : 'disabled'}>${pick(c.name)}</option>`)}</select></label>
                <div class="stepper" role="group" aria-label="${t('quantity')}">
                  <button type="button" data-step="-1" data-focus="minus${line.index}" aria-label="${t('decrease')}" ${line.qty <= 1 ? 'disabled' : ''}>${icon('minus')}</button>
                  <output>${line.qty}</output>
                  <button type="button" data-step="1" data-focus="plus${line.index}" aria-label="${t('increase')}" ${line.qty >= MAX_PER_LINE || allowed(line.product, line.color, line.size) === 0 ? 'disabled' : ''}>${icon('plus')}</button>
                </div>
              </div>
              ${line.ok ? '' : html`<p class="form-error">${t('unavailable')}</p>`}
            </div>
            <div class="line-end"><strong>${money(line.total)}</strong>
              <button type="button" class="icon-btn" data-remove aria-label="${t('remove')}">${icon('trash')}</button></div>
          </li>` : html`
          <li class="line is-bad" data-index="${line.index}"><div class="line-body"><p class="form-error">${t('unavailable')}</p></div>
            <button type="button" class="icon-btn" data-remove aria-label="${t('remove')}">${icon('trash')}</button></li>`))}
        </ul>
        <aside class="panel summary">
          <h2>${t('orderSummary')}</h2>
          <div data-coupon>${couponBlock()}</div>
          ${totalsBlock(cart)}
          ${freeFrom > 0 ? html`<p class="muted">${cart.subtotal >= freeFrom ? t('freeDone') : t('freeLeft', { n: money(freeFrom - cart.subtotal) })}</p>` : ''}
          ${cart.valid ? html`<a class="btn btn-block" href="#/checkout">${t('checkout')}</a>`
            : html`<button class="btn btn-block" disabled>${t('checkout')}</button>`}
          <a class="btn btn-quiet btn-block" href="#/products">${t('continueShopping')}</a>
        </aside>
      </div></section>`);
    paint(view);
    if (focused) view.querySelector(`[data-focus="${focused}"]`)?.focus();
  };

  let open = true;
  const onClick = (event) => {
    const index = Number(event.target.closest('[data-index]')?.dataset.index);
    const step = event.target.closest('[data-step]');
    if (step) updateLine(index, { qty: items[index].qty + Number(step.dataset.step) });
    else if (event.target.closest('[data-remove]')) { items.splice(index, 1); save(); }
    else if (event.target.closest('[data-coupon-remove]')) { dropCoupon(); draw(); }
  };
  const onSubmit = (event) => {
    if (!event.target.matches('form.coupon')) return;
    event.preventDefault();
    submitCoupon(event.target, () => { if (open) draw(); });
  };
  const onChange = (event) => {
    const field = event.target.dataset.field;
    if (field) updateLine(Number(event.target.closest('[data-index]').dataset.index), { [field]: event.target.value });
  };
  view.addEventListener('click', onClick);
  view.addEventListener('change', onChange);
  view.addEventListener('submit', onSubmit);
  const unsubscribe = onCartChange(() => {
    draw();
    if (coupon) refreshCoupon().then(() => { if (open) draw(); });
  });
  draw();
  return () => {
    open = false;
    unsubscribe();
    view.removeEventListener('click', onClick);
    view.removeEventListener('change', onChange);
    view.removeEventListener('submit', onSubmit);
  };
}
