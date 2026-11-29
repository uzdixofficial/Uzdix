import { html, icon, mount, $, busy, showFormError, toast, confirmDialog, modal } from '/js/ui.js';
import { money } from '/js/i18n.js';
import { api, report, pageHead } from './common.js';

const today = () => new Date().toLocaleDateString('en-CA');
const stateOf = (c) => {
  if (!c.active) return ['متوقف', 'off'];
  if (c.endsAt && c.endsAt < today()) return ['انتهى', 'off'];
  if (c.maxUses !== null && c.used >= c.maxUses) return ['استُنفد', 'off'];
  if (c.startsAt && c.startsAt > today()) return ['لم يبدأ', 'soon'];
  return ['ساري', 'on'];
};
const worth = (c) => (c.type === 'percent' ? `${c.value}%` : money(c.value));

export async function couponsPage(view) {
  let coupons = [];
  const load = async () => {
    ({ coupons } = await api('/api/admin/coupons'));
    mount($('[data-list]', view), coupons.length ? html`<div class="table-wrap"><table>
      <thead><tr><th>الكود</th><th>الخصم</th><th>أقل طلب</th><th>الاستخدام</th><th>الفترة</th><th>الحالة</th><th>إجراءات</th></tr></thead>
      <tbody>${coupons.map((c) => {
        const [label, kind] = stateOf(c);
        return html`<tr data-id="${c.id}">
          <td data-th="الكود"><strong dir="ltr">${c.code}</strong>${c.onePerPhone ? html`<span class="muted block">مرة لكل عميل</span>` : ''}</td>
          <td data-th="الخصم">${worth(c)}</td><td data-th="أقل طلب">${c.minSubtotal ? money(c.minSubtotal) : '—'}</td>
          <td data-th="الاستخدام">${c.used}${c.maxUses !== null ? ` من ${c.maxUses}` : ''}</td>
          <td data-th="الفترة">${c.startsAt || c.endsAt ? html`<bdi dir="ltr">${c.startsAt || '…'} → ${c.endsAt || '…'}</bdi>` : 'دائم'}</td>
          <td data-th="الحالة"><span class="pill state-${kind}">${label}</span></td>
          <td data-th="إجراءات"><div class="row-actions"><button type="button" class="btn btn-quiet btn-small" data-edit>تعديل</button>
            <button type="button" class="btn btn-quiet btn-small danger-text" data-delete>حذف</button></div></td></tr>`;
      })}</tbody></table></div>` : html`<p class="empty">لا توجد أكواد خصم. أنشئ أول كود وشاركه مع عملائك.</p>`);
  };
  mount(view, html`${pageHead('أكواد الخصم', html`<button type="button" class="btn" data-new>${icon('plus')} كود جديد</button>`)}
    <p class="muted">الخصم يُحسب على سعر المنتجات فقط، بدون التوصيل.</p><div data-list></div>`);
  view.addEventListener('click', async (event) => {
    if (event.target.closest('[data-new]')) { editor(null, load); return; }
    const coupon = coupons.find((c) => c.id === Number(event.target.closest('tr[data-id]')?.dataset.id));
    if (!coupon) return;
    if (event.target.closest('[data-edit]')) editor(coupon, load);
    else if (event.target.closest('[data-delete]') && await confirmDialog(`حذف الكود ${coupon.code}؟`, { confirm: 'حذف الكود' })) {
      try {
        await api(`/api/admin/coupons/${coupon.id}`, { method: 'DELETE' });
        toast('تم حذف الكود');
        await load();
      } catch (error) { report(error); }
    }
  });
  await load();
}

function editor(coupon, saved) {
  const c = coupon ?? { code: '', type: 'percent', value: 10, minSubtotal: 0, maxUses: null, onePerPhone: true, startsAt: '', endsAt: '', active: true };
  const input = (name, label, value, attrs) => html`<label class="field"><span>${label}</span><input name="${name}" value="${value}" ${attrs}></label>`;
  const { element, close } = modal(html`
    <div class="modal-head"><h2>${coupon ? 'تعديل كود' : 'كود خصم جديد'}</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">${icon('close')}</button></div>
    <form class="editor" novalidate>
      ${input('code', 'الكود (حروف إنجليزية وأرقام)', c.code, html`dir="ltr" maxlength="20" autocomplete="off" class="uppercase"`)}
      <div class="two"><label class="field"><span>نوع الخصم</span><select name="type"><option value="percent" ${c.type === 'percent' ? 'selected' : ''}>نسبة %</option><option value="fixed" ${c.type === 'fixed' ? 'selected' : ''}>مبلغ ثابت (ج.م)</option></select></label>
        ${input('value', 'القيمة', c.value, html`type="number" min="1" step="1"`)}</div>
      <div class="two">${input('minSubtotal', 'أقل قيمة طلب (0 بدون حد)', c.minSubtotal, html`type="number" min="0" step="1"`)}
        ${input('maxUses', 'أقصى عدد استخدامات (فارغ بدون حد)', c.maxUses ?? '', html`type="number" min="1" step="1"`)}</div>
      <div class="two">${input('startsAt', 'يبدأ يوم (اختياري)', c.startsAt, html`type="date"`)}${input('endsAt', 'ينتهي يوم (اختياري)', c.endsAt, html`type="date"`)}</div>
      <label class="check"><input type="checkbox" name="onePerPhone" ${c.onePerPhone ? 'checked' : ''}> مرة واحدة لكل رقم هاتف</label>
      <label class="check"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}> مفعّل</label>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">${coupon ? 'حفظ' : 'إنشاء الكود'}</button><button type="button" class="btn btn-quiet" data-close>إلغاء</button></div>
    </form>`);
  const form = $('form', element);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    const body = Object.fromEntries(['code', 'type', 'value', 'minSubtotal', 'maxUses', 'startsAt', 'endsAt'].map((k) => [k, form.elements[k].value]));
    Object.assign(body, { onePerPhone: form.onePerPhone.checked, active: form.active.checked });
    // Number inputs report text; the server expects whole numbers for these.
    if (body.type === 'percent') body.value = Number(body.value);
    if (body.maxUses !== '') body.maxUses = Number(body.maxUses);
    busy($('[type="submit"]', form), async () => {
      try {
        await api(coupon ? `/api/admin/coupons/${coupon.id}` : '/api/admin/coupons', { method: coupon ? 'PUT' : 'POST', body });
        close();
        toast(coupon ? 'تم حفظ الكود' : 'تم إنشاء الكود');
        await saved();
      } catch (error) { showFormError(form, error); }
    });
  });
}
