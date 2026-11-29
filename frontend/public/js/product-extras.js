/** Size guide, back-in-stock requests and sharing on the product page. */
import { html, modal, toast, busy, showFormError, $ } from './ui.js';
import { t, pick } from './i18n.js';
import { request, ApiError } from './api.js';
import { state, variantStock } from './store.js';

export function openSizeGuide() {
  const { rows, note } = state.settings.sizeGuide;
  modal(html`<h2>${t('sizeGuide')}</h2>
    <div class="table-scroll"><table class="size-table">
      <thead><tr><th>${t('size')}</th><th>${t('chest')}</th><th>${t('length')}</th><th>${t('sleeve')}</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><th scope="row"><bdi>${r.size}</bdi></th><td>${r.chest || '—'}</td><td>${r.length || '—'}</td><td>${r.sleeve || '—'}</td></tr>`)}</tbody>
    </table></div>
    <p class="muted">${pick(note)}</p>
    <div class="actions"><button type="button" class="btn btn-quiet" data-close>${t('close')}</button></div>`);
}

export function openStockRequest(product, colorName) {
  const color = product.colors.find((c) => c.name.en === colorName);
  const sizes = product.sizes.filter((s) => variantStock(product, colorName, s) === 0);
  const { element, close } = modal(html`<h2>${t('notifyTitle')}</h2>
    <p>${pick(product.name)}${t('comma')} ${pick(color.name)}</p>
    <form novalidate>
      <fieldset><legend>${t('size')}</legend><div class="size-choices">${sizes.map((s, i) => html`<label><input type="radio" name="size" value="${s}" ${i === 0 ? 'checked' : ''}><span>${s}</span></label>`)}</div></fieldset>
      <label class="field"><span>${t('phone')}</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20" required></label>
      <p class="muted">${t('notifyNote')}</p>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">${t('notifyMe')}</button><button type="button" class="btn btn-quiet" data-close>${t('cancel')}</button></div>
    </form>`);
  const form = $('form', element);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    busy($('[type="submit"]', form), async () => {
      try {
        await request('/api/stock-requests', { method: 'POST', body: {
          productId: product.id, color: colorName, size: form.elements.size.value, phone: form.elements.phone.value,
        } });
        close();
        toast(t('notifySaved'));
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        showFormError(form, error);
      }
    });
  });
}

export async function shareProduct(product) {
  const url = `${location.origin}/p/${product.id}`;
  if (navigator.share) {
    try { await navigator.share({ title: `${pick(product.name)} — Uzdix`, url }); return; } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(t('linkCopied'));
  } catch {
    const { element } = modal(html`<h2>${t('share')}</h2><input readonly dir="ltr" value="${url}">
      <div class="actions"><button type="button" class="btn btn-quiet" data-close>${t('close')}</button></div>`);
    $('input', element).select();
  }
}
