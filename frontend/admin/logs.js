import { html, mount, $ } from '/js/ui.js';
import { dateTime } from '/js/i18n.js';
import { api, session, report, pageHead, debounce } from './common.js';

export const ACTIONS = {
  'order.status': 'تغيير حالة طلب', 'order.note': 'إضافة تحديث لطلب', 'order.labels': 'تعديل وسوم طلب', 'order.delete': 'حذف طلب',
  'product.create': 'إضافة منتج', 'product.update': 'تعديل منتج', 'product.delete': 'حذف منتج',
  'inventory.add': 'إضافة مخزون', 'inventory.remove': 'خصم من المخزون', 'inventory.set': 'جرد مخزون',
  'ad.create': 'إنشاء إعلان', 'ad.update': 'تعديل إعلان', 'ad.activate': 'تفعيل إعلان', 'ad.deactivate': 'إيقاف إعلان', 'ad.delete': 'حذف إعلان',
  'support.reply': 'رد على عميل', 'support.close': 'إغلاق محادثة', 'support.reopen': 'إعادة فتح محادثة',
  'auth.login': 'تسجيل دخول', 'auth.logout': 'تسجيل خروج', 'auth.failed': 'محاولة دخول فاشلة', 'auth.password_changed': 'تغيير كلمة المرور', 'auth.founder_reset': 'إعادة تعيين حساب المؤسس', 'system.demo_reset': 'مسح البيانات التجريبية',
  'admin.create': 'إضافة مشرف', 'admin.update': 'تعديل مشرف', 'admin.delete': 'حذف مشرف', 'admin.signout': 'إنهاء جلسات مشرف',
  'settings.update': 'تعديل إعدادات الموقع',
  'order.confirm': 'تأكيد طلب', 'order.unconfirm': 'إلغاء تأكيد طلب', 'customer.block': 'حظر رقم', 'customer.unblock': 'إلغاء حظر رقم',
  'coupon.create': 'إنشاء كود خصم', 'coupon.update': 'تعديل كود خصم', 'coupon.delete': 'حذف كود خصم', 'review.update': 'مراجعة تقييم',
  'stock_request.update': 'متابعة طلب توفر', 'stock_request.delete': 'حذف طلب توفر', 'backup.create': 'نسخة احتياطية',
  'auth.2fa_enabled': 'تفعيل التحقق بخطوتين', 'auth.2fa_disabled': 'إيقاف التحقق بخطوتين', 'auth.recovery_used': 'دخول برمز طوارئ',
};

export const logTable = (logs) => (logs.length ? html`<div class="table-wrap"><table>
  <thead><tr><th>التاريخ والوقت</th><th>المنفّذ</th><th>الإجراء</th><th>العنصر</th><th>التفاصيل</th></tr></thead>
  <tbody>${logs.map((l) => html`<tr><td data-th="الوقت">${dateTime(l.createdAt)}</td>
    <td data-th="المنفّذ">${l.actor}${l.ip ? html`<small class="muted block" dir="ltr">${l.ip}</small>` : ''}</td>
    <td data-th="الإجراء">${ACTIONS[l.action] ?? l.action}</td><td data-th="العنصر"><bdi>${l.target || '—'}</bdi></td>
    <td data-th="التفاصيل">${l.details || '—'}</td></tr>`)}</tbody></table></div>` : html`<p class="empty">لا توجد سجلات مطابقة.</p>`);

export async function logsPage(view) {
  const founder = session.user.role === 'founder';
  const types = [['', 'كل الأنشطة'], ['order', 'الطلبات'], ['product', 'المنتجات'], ['inventory', 'المخزون'], ['ad', 'الإعلانات'], ['coupon', 'أكواد الخصم'], ['review', 'التقييمات'], ['customer', 'حظر العملاء'], ['stock_request', 'طلبات التوفر'], ['support', 'خدمة العملاء'],
    ...(founder ? [['auth', 'الدخول والخروج'], ['admin', 'المشرفون'], ['settings', 'الإعدادات'], ['backup', 'النسخ الاحتياطي']] : [])];
  let page = 1;
  mount(view, html`${pageHead('السجل والنشاط')}
    <form class="toolbar" role="search"><input type="search" name="q" placeholder="ابحث في السجل" aria-label="بحث">
      <select name="type" aria-label="نوع النشاط">${types.map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></form>
    <div data-list></div><div class="pager" data-pager></div>`);
  const form = $('form', view);
  let sequence = 0;
  const load = async () => {
    const mine = ++sequence;
    const data = await api(`/api/admin/logs?${new URLSearchParams({ q: form.q.value, type: form.type.value, page })}`);
    if (mine !== sequence) return;
    mount($('[data-list]', view), logTable(data.logs));
    mount($('[data-pager]', view), html`<button type="button" class="btn btn-quiet btn-small" data-go="-1" ${page <= 1 ? 'disabled' : ''}>الأحدث</button>
      <span>صفحة ${page} من ${data.pages} (${data.total} سجل)</span>
      <button type="button" class="btn btn-quiet btn-small" data-go="1" ${page >= data.pages ? 'disabled' : ''}>الأقدم</button>`);
  };
  form.addEventListener('input', debounce(() => { page = 1; load().catch(report); }, 250));
  form.addEventListener('submit', (e) => e.preventDefault());
  $('[data-pager]', view).addEventListener('click', (e) => {
    const button = e.target.closest('[data-go]');
    if (button) { page += Number(button.dataset.go); load().catch(report); }
  });
  await load();
}
