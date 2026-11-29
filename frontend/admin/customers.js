/** Everyone who ordered, grouped by phone, with blocking for numbers that abuse cash on delivery. */
import { html, mount, $, busy, showFormError, toast, confirmDialog, modal } from '/js/ui.js';
import { money, dateTime } from '/js/i18n.js';
import { api, report, pageHead, debounce } from './common.js';

export async function customersPage(view) {
  let page = 1;
  let data = { customers: [] };
  let sequence = 0;
  mount(view, html`${pageHead('العملاء', html`<button type="button" class="btn btn-quiet" data-new-block>حظر رقم</button>`)}
    <form class="toolbar" role="search"><input type="search" name="q" placeholder="ابحث بالاسم أو الهاتف" aria-label="بحث">
      <select name="filter" aria-label="تصفية"><option value="">كل العملاء</option><option value="repeat">اشتروا أكثر من مرة</option>
        <option value="returns">عندهم إلغاء أو مرتجع</option><option value="blocked">المحظورون</option></select></form>
    <p class="muted" data-count aria-live="polite"></p><div data-list></div><div class="pager" data-pager></div>`);
  const form = $('form', view);

  const load = async () => {
    const mine = ++sequence;
    const next = await api(`/api/admin/customers?${new URLSearchParams({ q: form.q.value, filter: form.filter.value, page })}`);
    if (mine !== sequence) return;
    data = next;
    $('[data-count]', view).textContent = `${data.total} عميل`;
    mount($('[data-list]', view), data.customers.length ? html`<div class="table-wrap"><table>
      <thead><tr><th>العميل</th><th>الهاتف</th><th>الطلبات</th><th>تم تسليمها</th><th>إلغاء / مرتجع</th><th>إجمالي المشتريات</th><th>آخر طلب</th><th>إجراء</th></tr></thead>
      <tbody>${data.customers.map((c, i) => html`<tr>
        <td data-th="العميل"><strong>${c.name || '—'}</strong><span class="muted block">${c.governorate}</span>
          ${c.blocked ? html`<span class="badge badge-sale">محظور</span><span class="muted block">${c.blocked.reason} (${c.blocked.by})</span>` : ''}</td>
        <td data-th="الهاتف"><bdi dir="ltr">${c.phone}</bdi></td>
        <td data-th="الطلبات">${c.orders}</td><td data-th="تم تسليمها">${c.delivered}</td>
        <td data-th="إلغاء / مرتجع">${c.cancelled} / ${c.returned}</td><td data-th="إجمالي المشتريات">${money(c.spent)}</td>
        <td data-th="آخر طلب">${c.lastCode ? html`<a href="#/orders/${c.lastCode}" dir="ltr">${c.lastCode}</a><span class="muted block">${dateTime(c.lastOrderAt)}</span>` : '—'}</td>
        <td data-th="إجراء"><button type="button" class="btn btn-quiet btn-small ${c.blocked ? '' : 'danger-text'}" data-row="${i}">${c.blocked ? 'إلغاء الحظر' : 'حظر'}</button></td>
      </tr>`)}</tbody></table></div>` : html`<p class="empty">لا يوجد عملاء مطابقون.</p>`);
    mount($('[data-pager]', view), data.pages > 1 ? html`<button type="button" class="btn btn-quiet btn-small" data-go="-1" ${page <= 1 ? 'disabled' : ''}>السابق</button>
      <span>صفحة ${page} من ${data.pages}</span><button type="button" class="btn btn-quiet btn-small" data-go="1" ${page >= data.pages ? 'disabled' : ''}>التالي</button>` : '');
  };

  const blockDialog = (phone = '') => {
    const { element, close } = modal(html`<h2>حظر رقم من الطلب</h2>
      <form novalidate><label class="field"><span>رقم الهاتف</span><input name="phone" type="tel" dir="ltr" maxlength="20" value="${phone}" ${phone ? 'readonly' : ''}></label>
      <label class="field"><span>السبب (للإدارة فقط)</span><input name="reason" maxlength="200"></label><p class="form-error" role="alert"></p>
      <div class="actions"><button class="btn btn-danger" type="submit">حظر الرقم</button><button type="button" class="btn btn-quiet" data-close>إلغاء</button></div></form>`);
    const blockForm = $('form', element);
    blockForm.addEventListener('submit', (event) => {
      event.preventDefault();
      showFormError(blockForm, null);
      busy($('[type="submit"]', blockForm), async () => {
        try {
          await api('/api/admin/customers/block', { method: 'POST', body: { phone: blockForm.phone.value, reason: blockForm.reason.value } });
          close();
          toast('تم حظر الرقم');
          await load();
        } catch (error) { showFormError(blockForm, error); }
      });
    });
  };

  form.addEventListener('input', debounce(() => { page = 1; load().catch(report); }, 250));
  form.addEventListener('submit', (e) => e.preventDefault());
  view.addEventListener('click', async (event) => {
    if (event.target.closest('[data-new-block]')) { blockDialog(); return; }
    const go = event.target.closest('[data-go]');
    if (go) { page += Number(go.dataset.go); load().catch(report); return; }
    const row = event.target.closest('[data-row]');
    if (!row) return;
    const customer = data.customers[Number(row.dataset.row)];
    if (!customer.blocked) { blockDialog(customer.phone); return; }
    if (!await confirmDialog(`إلغاء حظر الرقم ${customer.phone}؟`, { confirm: 'إلغاء الحظر' })) return;
    try {
      await api('/api/admin/customers/unblock', { method: 'POST', body: { phone: customer.phone } });
      toast('تم إلغاء الحظر');
      await load();
    } catch (error) { report(error); }
  });
  await load();
}
