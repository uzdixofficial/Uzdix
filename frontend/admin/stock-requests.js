/** Shoppers waiting for a sold-out colour and size. The team contacts them when it returns. */
import { html, mount, $, toast, confirmDialog } from '/js/ui.js';
import { dateTime } from '/js/i18n.js';
import { api, report, whatsappLink } from './common.js';

export function stockRequests(container) {
  let requests = [];
  let shown = '';
  const load = async (background = false) => {
    const data = await api('/api/admin/stock-requests', { background });
    const signature = JSON.stringify(data);
    if (signature === shown) return;
    shown = signature;
    ({ requests } = data);
    mount(container, requests.length ? html`<p class="muted">لما المقاس يتوفر، كلّم العميل وعلّم «تم التواصل».</p><div class="table-wrap"><table>
      <thead><tr><th>المنتج</th><th>الصنف</th><th>الهاتف</th><th>تاريخ الطلب</th><th>المتاح الآن</th><th>الحالة</th><th>إجراءات</th></tr></thead>
      <tbody>${requests.map((r) => html`<tr data-id="${r.id}">
        <td data-th="المنتج">${r.product}</td><td data-th="الصنف">${r.color}، <bdi>${r.size}</bdi></td>
        <td data-th="الهاتف"><bdi dir="ltr">${r.phone}</bdi></td><td data-th="تاريخ الطلب">${dateTime(r.createdAt)}</td>
        <td data-th="المتاح الآن"><span class="stock ${r.available ? '' : 'out'}">${r.available || 'نفد'}</span></td>
        <td data-th="الحالة">${r.contactedAt ? html`<span class="pill state-on">تم التواصل</span>` : html`<span class="pill ${r.available ? 'state-soon' : 'state-off'}">${r.available ? 'جاهز للتواصل' : 'منتظر'}</span>`}</td>
        <td data-th="إجراءات"><div class="row-actions">
          <a class="btn btn-quiet btn-small" target="_blank" rel="noopener noreferrer"
            href="${whatsappLink(r.phone, `أهلًا، معاك Uzdix. «${r.product}» (${r.color}، ${r.size}) رجع متاح دلوقتي.`)}">واتساب</a>
          <button type="button" class="btn btn-quiet btn-small" data-request-done="${r.contactedAt ? 'false' : 'true'}">${r.contactedAt ? 'إرجاع للقائمة' : 'تم التواصل'}</button>
          <button type="button" class="btn btn-quiet btn-small danger-text" data-request-delete>حذف</button></div></td></tr>`)}</tbody></table></div>`
      : html`<p class="empty">لا توجد طلبات. تظهر هنا لما عميل يطلب يتبلّغ بتوفر مقاس خلصان.</p>`);
    const waiting = requests.filter((r) => !r.contactedAt).length;
    const tab = $('[data-tab="requests"]');
    if (tab) tab.textContent = `طلبات التوفر${waiting ? ` (${waiting})` : ''}`;
  };

  container.addEventListener('click', async (event) => {
    const row = event.target.closest('tr[data-id]');
    if (!row) return;
    const done = event.target.closest('[data-request-done]');
    try {
      if (done) {
        await api(`/api/admin/stock-requests/${row.dataset.id}`, { method: 'PATCH', body: { contacted: done.dataset.requestDone === 'true' } });
        toast('تم التحديث');
      } else if (event.target.closest('[data-request-delete]') && await confirmDialog('حذف الطلب من القائمة؟', { confirm: 'حذف' })) {
        await api(`/api/admin/stock-requests/${row.dataset.id}`, { method: 'DELETE' });
        toast('تم الحذف');
      } else return;
      await load();
    } catch (error) { report(error); }
  });
  return load;
}
