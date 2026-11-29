/** Inventory dashboard: quantities per colour and size, restocking, corrections and history. */
import { html, icon, mount, paint, $, $$, busy, showFormError, toast, modal } from '/js/ui.js';
import { money, dateTime } from '/js/i18n.js';
import { api, session, report, pageHead, debounce } from './common.js';
import { summarizeStock } from './stock-summary.js';
import { stockRequests } from './stock-requests.js';
import { downloadCsv } from './csv.js';

export const MOVEMENT_TYPES = {
  restock: 'إضافة', remove: 'خصم', correction: 'جرد', order: 'طلب', order_return: 'مرتجع من طلب محذوف', order_cancel: 'إلغاء طلب', customer_return: 'مرتجع من العميل',
  initial: 'رصيد افتتاحي', migration: 'ترحيل من النسخة السابقة', variant_removed: 'حذف لون أو مقاس',
};
const OPERATIONS = {
  add: { label: 'إضافة كمية', field: 'الكمية المضافة', button: 'إضافة للمخزون', done: 'تمت إضافة الكمية' },
  remove: { label: 'خصم (تالف أو مفقود)', field: 'الكمية المخصومة', button: 'خصم من المخزون', done: 'تم خصم الكمية' },
  set: { label: 'جرد (تحديد العدد الفعلي)', field: 'العدد الفعلي الآن', button: 'حفظ العدد', done: 'تم تحديث العدد' },
};

const filters = { q: '', state: 'all', size: '', sort: 'low' };

const TABS = ['stock', 'summary', 'history', 'requests'];

const stateOf = (quantity, threshold) => (quantity === 0 ? 'out' : quantity <= threshold ? 'low' : 'ok');
const signed = (n) => html`<bdi dir="ltr" class="change ${n > 0 ? 'up' : 'down'}">${n > 0 ? `+${n}` : n}</bdi>`;

export const movementTable = (movements, { compact = false } = {}) => (movements.length ? html`<div class="table-wrap"><table>
  <thead><tr><th>الوقت</th>${compact ? '' : html`<th>المنتج</th><th>الصنف</th>`}<th>الحركة</th><th>التغيير</th><th>الرصيد بعدها</th><th>بواسطة</th><th>ملاحظة</th></tr></thead>
  <tbody>${movements.map((m) => html`<tr><td data-th="الوقت">${dateTime(m.createdAt)}</td>
    ${compact ? '' : html`<td data-th="المنتج">${m.product}</td><td data-th="الصنف">${m.color}، <bdi>${m.size}</bdi></td>`}
    <td data-th="الحركة">${MOVEMENT_TYPES[m.type] ?? m.type}</td><td data-th="التغيير">${signed(m.change)}</td>
    <td data-th="الرصيد بعدها">${m.balance}</td><td data-th="بواسطة">${m.actor}</td>
    <td data-th="ملاحظة">${m.orderCode ? html`<bdi dir="ltr">${m.orderCode}</bdi> ` : ''}${m.note || (m.orderCode ? '' : '—')}</td></tr>`)}</tbody></table></div>`
  : html`<p class="empty">لا توجد حركات مطابقة.</p>`);

const chips = (items, className = '') => (items.length
  ? html`<div class="stock-chips">${items.map((item) => html`<span class="stock-chip ${className}"><span>${item}</span></span>`)}</div>`
  : html`<span class="muted">لا يوجد</span>`);
const colorName = (c) => html`<i class="dot" data-color="${c.hex}"></i> ${c.name}`;

/** "Which sizes does each colour have" and "which colours does each size have". */
const summaryTables = ({ total, colors, sizes }) => html`
  <p class="summary-total">إجمالي القطع المتاحة: <strong data-summary-total>${total}</strong></p>
  <h2>حسب اللون</h2>
  <div class="table-wrap"><table class="stock-summary" data-by-color>
    <thead><tr><th>اللون</th><th>عدد القطع</th><th>المقاسات المتاحة وعدد كل مقاس</th><th>مقاسات خلصانة</th></tr></thead>
    <tbody>${colors.map((c) => html`<tr><td data-th="اللون"><strong>${colorName(c)}</strong></td>
      <td data-th="عدد القطع" class="row-total">${c.quantity}</td>
      <td data-th="المقاسات المتاحة">${chips(c.available.map((s) => html`<bdi>${s.size}</bdi>: <strong>${s.quantity}</strong>`))}</td>
      <td data-th="مقاسات خلصانة">${chips(c.out.map((s) => html`<bdi>${s}</bdi>`), 'out')}</td></tr>`)}</tbody></table></div>
  <h2>حسب المقاس</h2>
  <div class="table-wrap"><table class="stock-summary" data-by-size>
    <thead><tr><th>المقاس</th><th>عدد القطع</th><th>الألوان المتاحة وعدد كل لون</th><th>ألوان خلصانة</th></tr></thead>
    <tbody>${sizes.map((s) => html`<tr><td data-th="المقاس"><strong><bdi>${s.size}</bdi></strong></td>
      <td data-th="عدد القطع" class="row-total">${s.quantity}</td>
      <td data-th="الألوان المتاحة">${chips(s.available.map((c) => html`${colorName(c)}: <strong>${c.quantity}</strong>`))}</td>
      <td data-th="ألوان خلصانة">${chips(s.out.map(colorName), 'out')}</td></tr>`)}</tbody></table></div>`;

function exportStock(products, threshold) {
  const states = { out: 'نفد', low: 'منخفض', ok: 'متاح' };
  const rows = [['المنتج', 'اللون', 'المقاس', 'المتاح', 'محجوز في طلبات', 'تم تسليمه', 'سعر البيع', 'قيمة المتاح', 'الحالة']];
  for (const p of products) {
    for (const v of p.variants) {
      const color = p.colors.find((c) => c.id === v.colorId);
      rows.push([p.name.ar, color.name.ar, v.size, v.quantity, v.reserved, v.delivered, p.price,
        Math.round(v.quantity * p.price * 100) / 100, states[stateOf(v.quantity, threshold)]]);
    }
  }
  downloadCsv(`uzdix-inventory-${new Date().toLocaleDateString('en-CA')}.csv`, rows);
}

export async function inventoryPage(view, { query }) {
  let data = { products: [], threshold: 3 };
  let alive = true;
  let shown = '';
  let tab = TABS.includes(query.get('tab')) ? query.get('tab') : 'stock';
  let summaryProduct = '';
  let onlyProduct = Number(query.get('product')) || 0;
  const history = { productId: '', type: '', page: 1 };
  if (query.has('state')) filters.state = query.get('state');

  const canCreate = session.user.permissions.includes('products');
  mount(view, html`${pageHead('المخزون', html`<div class="actions">
      <button type="button" class="btn" data-add-stock>${icon('plus')} إضافة مخزون</button>
      ${canCreate ? html`<a class="btn btn-quiet" href="#/products?new=1">منتج جديد</a>` : ''}
      <button type="button" class="btn btn-quiet" data-export>تصدير Excel (CSV)</button></div>`)}
    <div class="tiles" data-summary></div>
    <div class="tabs inventory-tabs" role="group" aria-label="أقسام المخزون">
      <button type="button" data-tab="stock">الأصناف</button><button type="button" data-tab="summary">ملخص الألوان والمقاسات</button>
      <button type="button" data-tab="history">سجل حركة المخزون</button><button type="button" data-tab="requests">طلبات التوفر</button></div>
    <section data-panel="stock">
      <form class="toolbar" role="search" data-stock-filters>
        <input type="search" name="q" placeholder="ابحث باسم المنتج أو اللون" aria-label="بحث" value="${filters.q}">
        <select name="state" aria-label="حالة المخزون">${[['all', 'كل الأصناف'], ['attention', 'نفد أو منخفض'], ['out', 'نفد فقط'], ['low', 'منخفض فقط'], ['ok', 'متاح']].map(([k, l]) => html`<option value="${k}" ${filters.state === k ? 'selected' : ''}>${l}</option>`)}</select>
        <select name="size" aria-label="المقاس"></select>
        <select name="sort" aria-label="الترتيب">${[['low', 'الأقل كمية أولًا'], ['high', 'الأكثر كمية أولًا'], ['new', 'الأحدث إضافة'], ['name', 'الاسم']].map(([k, l]) => html`<option value="${k}" ${filters.sort === k ? 'selected' : ''}>${l}</option>`)}</select>
      </form>
      <p class="legend"><span class="key out"></span> نفد <span class="key low"></span> منخفض <span class="key ok"></span> متاح. اضغط على أي رقم لعرض تفاصيله وتعديله.</p>
      <div data-focus-note></div>
      <div class="stack" data-list></div>
    </section>
    <section data-panel="summary" hidden>
      <form class="toolbar" data-summary-filters><select name="productId" aria-label="المنتج"></select></form>
      <p class="muted">الأرقام هي المتاح للبيع الآن بعد خصم الطلبات، وتشمل المنتجات المخفية. الألوان المتشابهة في الاسم تُجمع معًا.</p>
      <div data-breakdown></div>
    </section>
    <section data-panel="requests" hidden><div data-requests></div></section>
    <section data-panel="history" hidden>
      <form class="toolbar" data-history-filters>
        <select name="productId" aria-label="المنتج"></select>
        <select name="type" aria-label="نوع الحركة"><option value="">كل الحركات</option>${Object.entries(MOVEMENT_TYPES).map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select>
      </form>
      <div data-movements></div><div class="pager" data-pager></div>
    </section>`);

  const stockForm = $('[data-stock-filters]', view);
  const historyForm = $('[data-history-filters]', view);
  const summaryForm = $('[data-summary-filters]', view);

  const drawSummary = () => {
    const variants = data.products.flatMap((p) => p.variants);
    const sum = (list, key) => list.reduce((total, x) => total + x[key], 0);
    const count = (state) => variants.filter((v) => stateOf(v.quantity, data.threshold) === state).length;
    const tile = (value, label, state, alert) => (state
      ? html`<button type="button" class="tile${alert ? ' tile-alert' : ''}" data-quick="${state}"><strong>${value}</strong><span>${label}</span></button>`
      : html`<div class="tile"><strong>${value}</strong><span>${label}</span></div>`);
    mount($('[data-summary]', view), [
      tile(sum(variants, 'quantity'), 'قطعة متاحة للبيع'),
      tile(money(Math.round(sum(data.products, 'value') * 100) / 100), 'قيمة المتاح بسعر البيع'),
      tile(`${data.products.length} / ${variants.length}`, 'منتجات / أصناف (لون ومقاس)'),
      tile(count('out'), 'أصناف نفدت', 'out', count('out') > 0),
      tile(count('low'), `أصناف منخفضة (${data.threshold} أو أقل)`, 'low', count('low') > 0),
      tile(sum(variants, 'reserved'), 'قطعة محجوزة في طلبات لم تُسلّم'),
      tile(sum(variants, 'delivered'), 'قطعة تم تسليمها'),
    ]);
  };

  const matches = (variant) => {
    const state = stateOf(variant.quantity, data.threshold);
    return (!filters.size || variant.size === filters.size)
      && (filters.state === 'all' || (filters.state === 'attention' ? state !== 'ok' : state === filters.state));
  };

  const productPanel = (p) => {
    const filtering = filters.state !== 'all' || filters.size;
    const sizes = filters.size ? [filters.size] : p.sizes;
    return html`<article class="panel stock-card" data-product="${p.id}">
      <header>
        <img src="${p.image}" alt="">
        <div class="stock-title"><h2>${p.name.ar}</h2>
          <span class="muted">${money(p.price)}${p.visible ? '' : '، مخفي من المتجر'}${p.lastRestockAt ? `، آخر إضافة ${dateTime(p.lastRestockAt)}` : ''}</span></div>
        <dl><div><dt>المتاح</dt><dd data-total>${p.total}</dd></div><div><dt>محجوز</dt><dd>${p.reserved}</dd></div>
          <div><dt>تم تسليمه</dt><dd>${p.delivered}</dd></div><div><dt>القيمة</dt><dd>${money(p.value)}</dd></div></dl>
        <div class="row-actions"><button type="button" class="btn btn-small" data-bulk>${icon('plus')} إضافة كميات</button>
          <button type="button" class="btn btn-quiet btn-small" data-history>السجل</button></div>
      </header>
      <div class="matrix-wrap"><table class="matrix">
        <thead><tr><th>اللون</th>${sizes.map((s) => html`<th><bdi>${s}</bdi></th>`)}<th>الإجمالي</th></tr></thead>
        <tbody>${p.colors.map((c) => {
          const row = p.variants.filter((v) => v.colorId === c.id);
          return html`<tr><th scope="row"><i class="dot" data-color="${c.hex}"></i> ${c.name.ar}</th>
            ${sizes.map((size) => {
              const v = row.find((x) => x.size === size);
              const state = stateOf(v.quantity, data.threshold);
              return html`<td><button type="button" class="qty-cell ${state}${filtering && !matches(v) ? ' dim' : ''}" data-color-id="${c.id}" data-size="${size}"
                aria-label="${c.name.ar} ${size}: ${v.quantity}">${v.quantity}</button></td>`;
            })}<td class="row-total">${row.reduce((total, v) => total + v.quantity, 0)}</td></tr>`;
        })}<tr class="size-totals"><th scope="row">إجمالي المقاس</th>
          ${sizes.map((size) => html`<td data-size-total="${size}">${p.variants.filter((v) => v.size === size).reduce((total, v) => total + v.quantity, 0)}</td>`)}
          <td>${p.total}</td></tr></tbody></table></div>
    </article>`;
  };

  const drawList = () => {
    const q = filters.q.trim().toLowerCase();
    const sorters = {
      low: (a, b) => a.total - b.total, high: (a, b) => b.total - a.total,
      new: (a, b) => b.id - a.id, name: (a, b) => a.name.ar.localeCompare(b.name.ar, 'ar'),
    };
    const list = data.products
      .filter((p) => !onlyProduct || p.id === onlyProduct)
      .filter((p) => !q || [p.name.ar, p.name.en, ...p.colors.flatMap((c) => [c.name.ar, c.name.en])].some((x) => x.toLowerCase().includes(q)))
      .filter((p) => p.variants.some(matches))
      .sort(sorters[filters.sort]);
    mount($('[data-focus-note]', view), onlyProduct ? html`<p><button type="button" class="btn btn-quiet btn-small" data-all>عرض كل المنتجات</button></p>` : '');
    mount($('[data-list]', view), list.length ? list.map(productPanel)
      : html`<p class="empty">${data.products.length ? 'لا توجد أصناف مطابقة.' : 'لا توجد منتجات بعد.'}</p>`);
    paint(view);
  };

  const drawBreakdown = () => {
    // A product deleted while selected falls back to the whole catalogue.
    const chosen = data.products.filter((p) => String(p.id) === summaryProduct);
    const list = chosen.length ? chosen : data.products;
    mount($('[data-breakdown]', view), list.length ? summaryTables(summarizeStock(list))
      : html`<p class="empty">لا توجد منتجات بعد.</p>`);
    paint(view);
  };

  const fillSelects = () => {
    const sizes = [...new Set(data.products.flatMap((p) => p.sizes))];
    mount(stockForm.elements.size, html`<option value="">كل المقاسات</option>${sizes.map((s) => html`<option value="${s}" ${filters.size === s ? 'selected' : ''}>${s}</option>`)}`);
    const productOptions = (selected) => html`<option value="">كل المنتجات</option>${data.products.map((p) => html`<option value="${p.id}" ${String(p.id) === selected ? 'selected' : ''}>${p.name.ar}</option>`)}`;
    mount(historyForm.elements.productId, productOptions(history.productId));
    mount(summaryForm.elements.productId, productOptions(summaryProduct));
  };

  const loadStock = async (background = false) => {
    const next = await api('/api/admin/inventory', { background });
    if (!alive) return;
    const signature = JSON.stringify(next);
    if (signature === shown) return;
    shown = signature;
    data = next;
    fillSelects();
    drawSummary();
    drawList();
    drawBreakdown();
  };

  let sequence = 0;
  const loadHistory = async (background = false) => {
    const mine = ++sequence;
    const result = await api(`/api/admin/inventory/movements?${new URLSearchParams(history)}`, { background });
    if (!alive || mine !== sequence) return;
    mount($('[data-movements]', view), movementTable(result.movements));
    mount($('[data-pager]', view), html`<button type="button" class="btn btn-quiet btn-small" data-go="-1" ${history.page <= 1 ? 'disabled' : ''}>الأحدث</button>
      <span>صفحة ${history.page} من ${result.pages} (${result.total} حركة)</span>
      <button type="button" class="btn btn-quiet btn-small" data-go="1" ${history.page >= result.pages ? 'disabled' : ''}>الأقدم</button>`);
  };

  const loadRequests = stockRequests($('[data-requests]', view));

  const showTab = (next) => {
    tab = next;
    $$('[data-tab]', view).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    $$('[data-panel]', view).forEach((el) => { el.hidden = el.dataset.panel !== tab; });
    if (tab === 'history') loadHistory().catch(report);
    if (tab === 'requests') loadRequests().catch(report);
  };

  const refresh = async () => {
    await loadStock();
    if (tab === 'history') await loadHistory();
  };

  stockForm.addEventListener('input', () => {
    Object.assign(filters, {
      q: stockForm.elements.q.value, state: stockForm.elements.state.value,
      size: stockForm.elements.size.value, sort: stockForm.elements.sort.value,
    });
    drawList();
  });
  stockForm.addEventListener('submit', (e) => e.preventDefault());
  summaryForm.addEventListener('input', () => {
    summaryProduct = summaryForm.elements.productId.value;
    drawBreakdown();
  });
  historyForm.addEventListener('input', debounce(() => {
    Object.assign(history, { productId: historyForm.elements.productId.value, type: historyForm.elements.type.value, page: 1 });
    loadHistory().catch(report);
  }, 100));

  view.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const product = data.products.find((p) => p.id === Number(button.closest('[data-product]')?.dataset.product));
    if (button.dataset.tab) showTab(button.dataset.tab);
    else if ('export' in button.dataset) exportStock(data.products, data.threshold);
    else if ('addStock' in button.dataset) {
      if (!data.products.length) toast('أضف منتجًا أولًا', { type: 'error' });
      else bulkDialog(data.products, null, refresh);
    } else if (button.dataset.quick) {
      filters.state = button.dataset.quick;
      stockForm.elements.state.value = filters.state;
      onlyProduct = 0;
      showTab('stock');
      drawList();
    } else if ('all' in button.dataset) { onlyProduct = 0; drawList(); }
    else if (button.dataset.go) { history.page += Number(button.dataset.go); loadHistory().catch(report); }
    else if (product && 'bulk' in button.dataset) bulkDialog(data.products, product, refresh);
    else if (product && 'history' in button.dataset) {
      Object.assign(history, { productId: String(product.id), type: '', page: 1 });
      historyForm.elements.productId.value = history.productId;
      historyForm.elements.type.value = '';
      showTab('history');
    } else if (product && button.dataset.size) {
      variantDialog(product, button.dataset.colorId, button.dataset.size, data.threshold, refresh);
    }
  });

  await loadStock();
  showTab(tab);
  loadRequests().catch(report);
  // Orders placed in the store change the numbers while the page is open.
  const timer = setInterval(() => {
    loadStock(true).catch(() => {});
    loadRequests(true).catch(() => {});
  }, 8000);
  return () => { alive = false; clearInterval(timer); };
}

const submitAdjustment = (body) => api('/api/admin/inventory/adjust', { method: 'POST', body });

/** Details of one colour and size, with add, remove and count operations. */
function variantDialog(product, colorId, size, threshold, saved) {
  const color = product.colors.find((c) => c.id === colorId);
  const variant = product.variants.find((v) => v.colorId === colorId && v.size === size);
  let current = variant.quantity;
  const { element, close } = modal(html`
    <div class="modal-head"><h2>${product.name.ar}</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">${icon('close')}</button></div>
    <p><i class="dot" data-color="${color.hex}"></i> ${color.name.ar}، مقاس <bdi>${size}</bdi></p>
    <div class="tiles small-tiles">
      <div class="tile"><strong data-current class="stock ${stateOf(current, threshold)}">${current}</strong><span>المتاح الآن</span></div>
      <div class="tile"><strong>${variant.reserved}</strong><span>محجوز</span></div>
      <div class="tile"><strong>${variant.delivered}</strong><span>تم تسليمه</span></div></div>
    <form class="editor" novalidate>
      <label class="field"><span>العملية</span><select name="operation">${Object.entries(OPERATIONS).map(([k, o]) => html`<option value="${k}">${o.label}</option>`)}</select></label>
      <label class="field"><span data-quantity-label>${OPERATIONS.add.field}</span><input name="quantity" type="number" inputmode="numeric" min="0" step="1" autofocus></label>
      <label class="field"><span data-note-label>ملاحظة (اختياري)</span><input name="note" maxlength="200" placeholder="مثال: شحنة جديدة من المصنع"></label>
      <p class="muted" data-preview aria-live="polite"></p>
      <p class="form-error" role="alert"></p>
      <button type="submit" class="btn btn-block">${OPERATIONS.add.button}</button>
    </form>
    <h3>آخر حركات هذا الصنف</h3><div data-recent><p class="muted">جارٍ التحميل…</p></div>`, { wide: true });

  const form = $('form', element);
  const preview = () => {
    const operation = form.elements.operation.value;
    const raw = form.elements.quantity.value;
    const n = Number(raw);
    const after = operation === 'add' ? current + n : operation === 'remove' ? current - n : n;
    $('[data-preview]', element).textContent = raw === '' ? '' : after < 0 ? 'لا يمكن خصم أكثر من المتاح' : `الرصيد بعد الحفظ: ${after}`;
  };
  form.addEventListener('input', (event) => {
    showFormError(form, null);
    if (event.target.name === 'operation') {
      const operation = OPERATIONS[event.target.value];
      $('[data-quantity-label]', form).textContent = operation.field;
      $('[data-note-label]', form).textContent = event.target.value === 'add' ? 'ملاحظة (اختياري)' : 'السبب (مطلوب)';
      $('[type="submit"]', form).textContent = operation.button;
    }
    preview();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    const operation = form.elements.operation.value;
    if (form.elements.quantity.value === '') { showFormError(form, { message: 'اكتب الكمية', fields: { quantity: 1 } }); return; }
    busy($('[type="submit"]', form), async () => {
      try {
        await submitAdjustment({
          productId: product.id, operation, note: form.elements.note.value,
          items: [{ colorId, size, quantity: form.elements.quantity.value, expected: current }],
        });
        close();
        toast(OPERATIONS[operation].done);
        await saved();
      } catch (error) {
        showFormError(form, error);
        // Someone else changed the number: show the new one before the next attempt.
        if (error.code === 'changed') {
          const fresh = await api('/api/admin/inventory');
          current = fresh.products.find((p) => p.id === product.id)?.variants
            .find((v) => v.colorId === colorId && v.size === size)?.quantity ?? current;
          $('[data-current]', element).textContent = current;
          preview();
        }
      }
    });
  });

  api(`/api/admin/inventory/movements?${new URLSearchParams({ productId: product.id, colorId, size })}`)
    .then((result) => mount($('[data-recent]', element), movementTable(result.movements.slice(0, 8), { compact: true })))
    .catch(report);
}

/** Receiving a shipment: type quantities in a colour × size grid and add them in one step. */
function bulkDialog(products, selected, saved) {
  let product = selected ?? products[0];
  const { element, close } = modal(html`
    <div class="modal-head"><h2>إضافة مخزون</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">${icon('close')}</button></div>
    <form class="editor" novalidate>
      <label class="field"><span>المنتج</span><select name="product">${[...products].sort((a, b) => a.name.ar.localeCompare(b.name.ar, 'ar')).map((p) => html`<option value="${p.id}" ${p.id === product.id ? 'selected' : ''}>${p.name.ar}</option>`)}</select></label>
      <div class="fill-row"><label class="field"><span>نفس الكمية لكل الأصناف (اختياري)</span><input name="fill" type="number" min="0" step="1" inputmode="numeric"></label>
        <button type="button" class="btn btn-quiet" data-fill>تعبئة الخانات</button></div>
      <p class="muted">اكتب الكمية <strong>المضافة</strong> لكل صنف، واترك الخانة فارغة لو مفيش إضافة. الرقم الصغير هو المتاح حاليًا.</p>
      <div data-grid></div>
      <label class="field"><span>ملاحظة (اختياري)</span><input name="note" maxlength="200" placeholder="مثال: شحنة جديدة من المصنع"></label>
      <p data-sum aria-live="polite"></p>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">إضافة للمخزون</button><button type="button" class="btn btn-quiet" data-close>إلغاء</button></div>
    </form>`, { wide: true });

  const form = $('form', element);
  const inputs = () => $$('[data-size]', form);
  const drawSum = () => {
    const total = inputs().reduce((sum, i) => sum + (Number(i.value) > 0 ? Number(i.value) : 0), 0);
    $('[data-sum]', form).textContent = `إجمالي القطع المضافة: ${total}`;
  };
  const drawGrid = () => {
    mount($('[data-grid]', form), html`<div class="matrix-wrap"><table class="matrix">
      <thead><tr><th>اللون</th>${product.sizes.map((s) => html`<th><bdi>${s}</bdi></th>`)}</tr></thead>
      <tbody>${product.colors.map((c) => html`<tr><th scope="row"><i class="dot" data-color="${c.hex}"></i> ${c.name.ar}</th>
        ${product.sizes.map((size) => html`<td><input type="number" min="0" step="1" inputmode="numeric" data-color-id="${c.id}" data-size="${size}" aria-label="${c.name.ar} ${size}">
          <small class="muted">${product.variants.find((v) => v.colorId === c.id && v.size === size).quantity}</small></td>`)}</tr>`)}</tbody></table></div>`);
    paint(element);
    drawSum();
  };
  form.addEventListener('change', (event) => {
    if (event.target.name !== 'product') return;
    product = products.find((p) => p.id === Number(event.target.value));
    drawGrid();
  });
  form.addEventListener('input', () => { showFormError(form, null); drawSum(); });
  form.addEventListener('click', (event) => {
    if (!event.target.closest('[data-fill]')) return;
    const value = form.elements.fill.value;
    inputs().forEach((input) => { input.value = value; });
    showFormError(form, null);
    drawSum();
  });
  form.addEventListener('keydown', (event) => {
    // Enter in the "same quantity" box fills the grid instead of submitting.
    if (event.key === 'Enter' && event.target.name === 'fill') { event.preventDefault(); $('[data-fill]', form).click(); }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    const items = inputs().filter((i) => i.value !== '' && Number(i.value) !== 0)
      .map((i) => ({ colorId: i.dataset.colorId, size: i.dataset.size, quantity: i.value }));
    if (!items.length) { showFormError(form, { message: 'اكتب كمية لصنف واحد على الأقل' }); return; }
    busy($('[type="submit"]', form), async () => {
      try {
        await submitAdjustment({ productId: product.id, operation: 'add', note: form.elements.note.value, items });
        close();
        toast(`تمت إضافة المخزون إلى «${product.name.ar}»`);
        await saved();
      } catch (error) { showFormError(form, error); }
    });
  });
  drawGrid();
}
