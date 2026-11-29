import { html, icon, mount, paint, $, busy, showFormError, toast, confirmDialog, modal } from '/js/ui.js';
import { money, dateTime } from '/js/i18n.js';
import { request } from '/js/api.js';
import { api, session, report, STATUS, CLOSED, statusPill, pageHead, debounce, whatsappLink } from './common.js';

const filters = { q: '', status: '', governorate: '', from: '', to: '' };
const SUGGESTED_LABELS = ['عاجل', 'هدية', 'في انتظار الرد', 'العميل لا يرد'];
const ACTIVE = Object.keys(STATUS).filter((s) => !CLOSED.includes(s));

export async function ordersPage(view, { query }) {
  if (query.has('status')) Object.assign(filters, { q: '', status: query.get('status'), governorate: '', from: '', to: '' });
  const option = (value, label, selected) => html`<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`;
  mount(view, html`${pageHead('الطلبات')}
    <form class="toolbar" role="search">
      <input type="search" name="q" placeholder="ابحث برقم الطلب أو الاسم أو الهاتف أو الوسم" aria-label="بحث" value="${filters.q}">
      <select name="status" aria-label="الحالة">${option('', 'كل الحالات', filters.status)}${option('unconfirmed', 'في انتظار التأكيد', filters.status)}
        ${Object.entries(STATUS).map(([k, v]) => option(k, v, filters.status))}</select>
      <select name="governorate" aria-label="المحافظة">${option('', 'كل المحافظات', filters.governorate)}</select>
      <label>من<input type="date" name="from" value="${filters.from}"></label>
      <label>إلى<input type="date" name="to" value="${filters.to}"></label>
      <button type="reset" class="btn btn-quiet">مسح</button>
    </form>
    <p class="muted" data-count aria-live="polite"></p><div data-list></div>`);
  const form = $('form', view);
  let alive = true;
  let shown = '';
  let sequence = 0;

  const load = async (background = false) => {
    const mine = ++sequence;
    const data = await api(`/api/admin/orders?${new URLSearchParams(filters)}`, { background });
    if (!alive || mine !== sequence) return;
    if (form.governorate.options.length === 1) {
      for (const g of data.governorates) form.governorate.add(new Option(g.ar, g.code, false, g.code === filters.governorate));
    }
    const signature = JSON.stringify(data);
    if (signature === shown) return;
    shown = signature;
    $('[data-count]', view).textContent = `${data.total} طلب`;
    mount($('[data-list]', view), data.orders.length ? html`<div class="table-wrap"><table>
      <thead><tr><th>رقم الطلب</th><th>العميل</th><th>الهاتف</th><th>المحافظة</th><th>القطع</th><th>الإجمالي</th><th>الحالة</th><th>التاريخ</th></tr></thead>
      <tbody>${data.orders.map((o) => html`<tr>
        <td data-th="رقم الطلب"><a href="#/orders/${o.code}" dir="ltr">${o.code}</a></td>
        <td data-th="العميل">${o.customer}</td><td data-th="الهاتف"><bdi dir="ltr">${o.phone}</bdi></td>
        <td data-th="المحافظة">${o.governorate || '—'}</td>
        <td data-th="القطع">${o.items}</td><td data-th="الإجمالي">${money(o.total)}</td>
        <td data-th="الحالة">${statusPill(o.status)} ${o.status === 'received' && !o.confirmed ? html`<span class="pill pill-unconfirmed">لم يتأكد</span>` : ''}
          ${o.labels.map((l) => html`<span class="badge">${l}</span>`)}</td>
        <td data-th="التاريخ">${dateTime(o.createdAt)}</td></tr>`)}</tbody></table></div>`
      : html`<p class="empty">لا توجد طلبات مطابقة.</p>`);
  };
  const apply = () => {
    for (const name of Object.keys(filters)) filters[name] = form.elements[name].value;
    load().catch(report);
  };
  form.addEventListener('input', debounce(apply, 250));
  form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  form.addEventListener('reset', (e) => {
    e.preventDefault();
    for (const name of Object.keys(filters)) form.elements[name].value = '';
    apply();
  });
  await load();
  const timer = setInterval(() => load(true).catch(() => {}), 10_000);
  return () => { alive = false; clearInterval(timer); };
}

const totals = (order) => html`<dl class="totals"><div><dt>المجموع الفرعي</dt><dd>${money(order.subtotal)}</dd></div>
  ${order.discount ? html`<div><dt>خصم${order.couponCode ? html` (<bdi dir="ltr">${order.couponCode}</bdi>)` : ''}</dt><dd>${money(order.discount)}</dd></div>` : ''}
  <div><dt>التوصيل</dt><dd>${order.deliveryFee ? money(order.deliveryFee) : 'مجاني'}</dd></div>
  <div class="grand"><dt>الإجمالي</dt><dd>${money(order.total)}</dd></div></dl>`;

/** Printed on its own: the sheet that goes in the parcel. */
const invoice = (order, shop) => html`<section class="invoice" aria-hidden="true">
  <header><img src="/assets/images/logo.svg" alt="" width="56" height="56">
    <div><strong class="invoice-brand">Uzdix</strong><span dir="ltr">WEAR YOUR IDENTITY</span></div>
    <div class="invoice-code"><span>فاتورة طلب</span><strong dir="ltr">${order.code}</strong><span>${dateTime(order.createdAt)}</span></div></header>
  <dl class="invoice-to"><div><dt>العميل</dt><dd>${order.customer.name}</dd></div>
    <div><dt>الهاتف</dt><dd><bdi dir="ltr">${order.customer.phone}</bdi></dd></div>
    <div><dt>العنوان</dt><dd>${order.governorate ? `${order.governorate.ar}، ` : ''}${order.customer.address}</dd></div>
    ${order.customer.notes ? html`<div><dt>ملاحظات</dt><dd>${order.customer.notes}</dd></div>` : ''}</dl>
  <table><thead><tr><th>المنتج</th><th>اللون</th><th>المقاس</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
    <tbody>${order.items.map((i) => html`<tr><td>${i.name.ar}</td><td>${i.color.name.ar}</td><td><bdi>${i.size}</bdi></td><td>${i.quantity}</td>
      <td>${money(i.unitPrice)}</td><td>${money(i.lineTotal)}</td></tr>`)}</tbody></table>
  ${totals(order)}
  <p class="invoice-due">المطلوب تحصيله عند الاستلام: <strong>${money(order.total)}</strong></p>
  <footer>${[shop.contactPhone, shop.contactEmail].filter(Boolean).map((v) => html`<bdi dir="ltr">${v}</bdi>`)}<bdi dir="ltr">instagram.com/uzdix.official</bdi></footer>
</section>`;

export async function orderPage(view, { id }) {
  let [data, shop] = await Promise.all([api(`/api/admin/orders/${encodeURIComponent(id)}`), request('/api/settings')]);
  let labels = [...data.order.labels];

  const drawLabels = () => {
    mount($('[data-labels]', view), labels.length
      ? labels.map((l, i) => html`<span class="badge">${l}<button type="button" data-remove-label="${i}" aria-label="حذف الوسم ${l}">×</button></span>`)
      : html`<span class="muted">لا توجد وسوم</span>`);
  };

  const apply = (next, message) => {
    data = next;
    labels = [...data.order.labels];
    toast(message);
    draw();
  };
  const patch = async (body, message) => apply(await api(`/api/admin/orders/${data.order.code}`, { method: 'PATCH', body }), message);

  const confirmation = (order) => {
    if (CLOSED.includes(order.status) || (order.confirmedAt === null && order.status === 'delivered')) return '';
    const message = `أهلًا ${order.customer.name}، معاك Uzdix بخصوص طلبك ${order.code} بإجمالي ${order.total} ج.م (الدفع عند الاستلام). `
      + `ممكن نأكد العنوان: ${order.governorate ? `${order.governorate.ar}، ` : ''}${order.customer.address}؟`;
    return html`<section class="panel confirm-box${order.confirmedAt ? ' is-done' : ''}">
      <h2>تأكيد الطلب مع العميل</h2>
      ${order.confirmedAt ? html`<p class="ok-text">${icon('check')} تم التأكيد بواسطة ${order.confirmedBy || '—'}، ${dateTime(order.confirmedAt)}</p>`
        : html`<p class="muted">${data.requireConfirmation ? 'لازم تأكد الطلب قبل ما تنقله لأي حالة بعد «تم استلام الطلب».' : 'كلّم العميل وأكد الطلب قبل التجهيز.'}</p>`}
      <div class="row-actions">
        <a class="btn btn-quiet btn-small" href="tel:${order.customer.phone}">اتصال</a>
        <a class="btn btn-quiet btn-small" href="${whatsappLink(order.customer.phone, message)}" target="_blank" rel="noopener noreferrer">رسالة واتساب</a>
        <button type="button" class="btn btn-small${order.confirmedAt ? ' btn-quiet' : ''}" data-confirm="${order.confirmedAt ? 'false' : 'true'}">${order.confirmedAt ? 'إلغاء التأكيد' : 'تم التأكيد'}</button>
      </div></section>`;
  };

  const statusPanel = (order) => {
    if (CLOSED.includes(order.status)) {
      return html`<section class="panel"><h2>الطلب مغلق</h2><p class="muted">حالة «${STATUS[order.status]}» نهائية ولا يمكن تغييرها.</p></section>`;
    }
    const choices = [...ACTIVE, ...(order.status !== 'delivered' ? ['cancelled'] : []),
      ...(['out_for_delivery', 'delivered'].includes(order.status) ? ['returned'] : [])];
    return html`<form class="panel" data-status-form novalidate><h2>تحديث الحالة</h2>
      <label class="field"><span>حالة الطلب</span><select name="status">
        ${choices.map((k) => html`<option value="${k}" ${order.status === k ? 'selected' : ''}>${STATUS[k]}</option>`)}</select></label>
      <label class="field"><span data-note-label>تحديث للعميل (اختياري)</span><textarea name="note" rows="2" maxlength="300" placeholder="مثال: المندوب هيتواصل معاك خلال ساعة"></textarea><small class="muted">يظهر في صفحة تتبع الطلب.</small></label>
      <label class="check" data-restock hidden><input type="checkbox" name="restock" checked> رجّع القطع للمخزون (شيل العلامة لو وصلت تالفة)</label>
      <p class="muted" data-closing hidden></p>
      <p class="form-error" role="alert"></p>
      <button class="btn btn-block" type="submit">حفظ التحديث</button>
    </form>`;
  };

  function draw() {
    const { order, otherOrders, blocked } = data;
    mount(view, html`<a class="back" href="#/orders">كل الطلبات</a>
      ${pageHead(html`طلب <bdi dir="ltr">${order.code}</bdi>`, html`<div class="row-actions">${statusPill(order.status)}
        <button type="button" class="btn btn-quiet btn-small" data-print>${icon('print')} طباعة الفاتورة</button></div>`)}
      <div class="columns">
        <div class="stack">
          <section class="panel"><h2>المنتجات</h2>
            <ul class="receipt-items">${order.items.map((i) => html`<li><img src="${i.image}" alt="">
              <div><strong>${i.name.ar}</strong><span class="muted">المقاس: ${i.size}</span>
              <span class="muted"><i class="dot" data-color="${i.color.hex}"></i> ${i.color.name.ar}</span>
              <span class="muted">${i.quantity} × ${money(i.unitPrice)}</span></div><strong>${money(i.lineTotal)}</strong></li>`)}</ul>
            ${totals(order)}
          </section>
          <section class="panel"><h2>بيانات العميل ${blocked ? html`<span class="badge badge-sale">رقم محظور</span>` : ''}</h2>
            <dl class="facts"><div><dt>الاسم</dt><dd>${order.customer.name}</dd></div>
              <div><dt>الهاتف</dt><dd><a href="tel:${order.customer.phone}" dir="ltr">${order.customer.phone}</a></dd></div>
              <div><dt>المحافظة</dt><dd>${order.governorate?.ar ?? '—'}</dd></div>
              <div><dt>العنوان</dt><dd>${order.customer.address}</dd></div>
              <div><dt>ملاحظات العميل</dt><dd>${order.customer.notes || '—'}</dd></div>
              <div><dt>الدفع</dt><dd>عند الاستلام</dd></div>
              <div><dt>تاريخ الطلب</dt><dd>${dateTime(order.createdAt)}</dd></div></dl>
            ${otherOrders.length ? html`<h3>طلبات أخرى بنفس الهاتف</h3><ul class="low-list">${otherOrders.map((o) => html`
              <li><a href="#/orders/${o.code}" dir="ltr">${o.code}</a><span>${money(o.total)}</span>${statusPill(o.status)}</li>`)}</ul>` : ''}
            <button type="button" class="btn btn-quiet btn-small ${blocked ? '' : 'danger-text'}" data-block>${icon('ban')} ${blocked ? 'إلغاء حظر الرقم' : 'حظر الرقم من الطلب'}</button>
          </section>
        </div>
        <div class="stack">
          ${confirmation(order)}
          ${statusPanel(order)}
          <section class="panel"><h2>وسوم الطلب</h2><p class="muted">تظهر للعميل في صفحة التتبع.</p>
            <div class="labels" data-labels></div>
            <form class="inline-form" data-label-form><input name="label" maxlength="30" aria-label="وسم جديد" placeholder="اكتب وسمًا" list="label-ideas">
              <datalist id="label-ideas">${SUGGESTED_LABELS.map((l) => html`<option value="${l}"></option>`)}</datalist>
              <button class="btn btn-quiet" type="submit">إضافة</button></form>
          </section>
          <section class="panel"><h2>سجل الطلب</h2>
            <ul class="timeline">${[...order.history].reverse().map((h) => html`<li><strong>${STATUS[h.status]}</strong>
              ${h.note ? html`<p>${h.note}</p>` : ''}<span class="muted">${h.by}، ${dateTime(h.createdAt)}</span></li>`)}</ul>
          </section>
          ${session.user.role === 'founder' ? html`<button type="button" class="btn btn-danger" data-delete>${icon('trash')} حذف الطلب نهائيًا</button>` : ''}
        </div>
      </div>
      ${invoice(order, shop)}`);
    paint(view);
    drawLabels();
  }

  view.addEventListener('change', (event) => {
    const form = event.target.closest('[data-status-form]');
    if (!form || event.target.name !== 'status') return;
    const status = form.status.value;
    const closing = CLOSED.includes(status);
    $('[data-note-label]', form).textContent = closing ? 'السبب (مطلوب)' : 'تحديث للعميل (اختياري)';
    form.note.placeholder = closing ? 'مثال: العميل طلب الإلغاء' : 'مثال: المندوب هيتواصل معاك خلال ساعة';
    $('[data-restock]', form).hidden = status !== 'returned';
    const hint = $('[data-closing]', form);
    hint.hidden = !closing;
    hint.textContent = status === 'cancelled' ? 'القطع هترجع للمخزون، وكود الخصم (لو موجود) هيتحرر.' : 'المرتجع لا يُحسب ضمن المبيعات.';
  });

  view.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    if (form.matches('[data-status-form]')) {
      showFormError(form, null);
      const status = form.status.value;
      const button = $('[type="submit"]', form);
      const save = () => busy(button, () => patch({ status, note: form.note.value, restock: form.restock.checked }, 'تم حفظ التحديث')
        .catch((error) => showFormError(form, error)));
      if (!CLOSED.includes(status)) { save(); return; }
      if (form.note.value.trim().length < 3) { showFormError(form, { message: 'اكتب السبب', fields: { note: 1 } }); return; }
      confirmDialog(`تسجيل الطلب «${STATUS[status]}»؟ الخطوة دي نهائية.`, { confirm: 'تأكيد' }).then((yes) => yes && save());
    } else {
      const value = form.label.value.trim();
      if (!value) { form.label.focus(); return; }
      busy($('button', form), () => patch({ labels: [...labels, value] }, 'تمت إضافة الوسم').catch(report));
    }
  });

  const block = async () => {
    const { phone } = data.order.customer;
    const reload = () => api(`/api/admin/orders/${data.order.code}`);
    if (data.blocked) {
      await api('/api/admin/customers/unblock', { method: 'POST', body: { phone } });
      apply(await reload(), 'تم إلغاء الحظر');
      return;
    }
    const { element, close } = modal(html`<h2>حظر <bdi dir="ltr">${phone}</bdi></h2>
      <p class="muted">لن يقدر هذا الرقم على عمل طلبات جديدة. السبب يظهر للإدارة فقط.</p>
      <form novalidate><label class="field"><span>السبب</span><input name="reason" maxlength="200"></label><p class="form-error" role="alert"></p>
      <div class="actions"><button class="btn btn-danger" type="submit">حظر الرقم</button><button type="button" class="btn btn-quiet" data-close>إلغاء</button></div></form>`);
    const form = $('form', element);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      showFormError(form, null);
      busy($('[type="submit"]', form), async () => {
        try {
          await api('/api/admin/customers/block', { method: 'POST', body: { phone, reason: form.reason.value } });
          close();
          apply(await reload(), 'تم حظر الرقم');
        } catch (error) { showFormError(form, error); }
      });
    });
  };

  view.addEventListener('click', async (event) => {
    const remove = event.target.closest('[data-remove-label]');
    if (remove) {
      remove.disabled = true;
      patch({ labels: labels.filter((_, i) => i !== Number(remove.dataset.removeLabel)) }, 'تم حذف الوسم').catch(report);
      return;
    }
    if (event.target.closest('[data-print]')) { window.print(); return; }
    const confirm = event.target.closest('[data-confirm]');
    if (confirm) {
      busy(confirm, () => api(`/api/admin/orders/${data.order.code}/confirm`, { method: 'POST', body: { confirmed: confirm.dataset.confirm === 'true' } })
        .then((next) => apply(next, confirm.dataset.confirm === 'true' ? 'تم تأكيد الطلب' : 'تم إلغاء التأكيد')).catch(report));
      return;
    }
    const blockButton = event.target.closest('[data-block]');
    if (blockButton) { busy(blockButton, () => block().catch(report)); return; }
    const button = event.target.closest('[data-delete]');
    if (!button) return;
    if (!await confirmDialog(`حذف الطلب ${data.order.code} نهائيًا؟ ترجع القطع للمخزون لو الطلب لسه ما اتسلمش وما اتقفلش.`, { confirm: 'حذف الطلب' })) return;
    busy(button, async () => {
      try {
        await api(`/api/founder/orders/${data.order.code}`, { method: 'DELETE' });
        toast('تم حذف الطلب');
        location.hash = '#/orders';
      } catch (error) { report(error); }
    });
  });
  draw();
}
