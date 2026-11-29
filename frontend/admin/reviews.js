import { html, mount, $, $$, busy, toast } from '/js/ui.js';
import { dateTime } from '/js/i18n.js';
import { api, session, report, pageHead } from './common.js';

const TABS = [['pending', 'في انتظار المراجعة'], ['approved', 'منشورة'], ['hidden', 'مخفية'], ['', 'الكل']];

export async function reviewsPage(view) {
  let tab = 'pending';
  let sequence = 0;
  mount(view, html`${pageHead('التقييمات')}
    <p class="muted">تقدر تنشر التقييم أو تخفيه أو ترد عليه، لكن نص العميل لا يتعدّل. الرد يظهر للعملاء باسم Uzdix.</p>
    <div class="tabs inventory-tabs" role="group" aria-label="حالة التقييم">${TABS.map(([k, v]) => html`<button type="button" data-tab="${k}">${v}</button>`)}</div>
    <div class="stack" data-list></div>`);
  const load = async () => {
    const mine = ++sequence;
    const data = await api(`/api/admin/reviews?status=${tab}`);
    if (mine !== sequence) return;
    $$('[data-tab]', view).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    $('[data-tab="pending"]', view).textContent = `${TABS[0][1]}${data.pending ? ` (${data.pending})` : ''}`;
    mount($('[data-list]', view), data.reviews.length ? data.reviews.map((r) => html`
      <article class="panel review-card" data-id="${r.id}">
        <header><strong class="score" aria-label="${r.rating} من 5"><bdi dir="ltr">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</bdi></strong>
          <strong>${r.product || 'منتج محذوف'}</strong><span class="muted">${r.author}، ${dateTime(r.createdAt)}</span>
          ${session.user.permissions.includes('orders') ? html`<a href="#/orders/${r.orderCode}" dir="ltr">${r.orderCode}</a>` : html`<bdi class="muted" dir="ltr">${r.orderCode}</bdi>`}</header>
        <p dir="auto" class="review-text">${r.body || html`<span class="muted">بدون تعليق</span>`}</p>
        <label class="field"><span>رد المتجر (اختياري)</span><textarea rows="2" maxlength="600" data-reply>${r.reply}</textarea></label>
        <div class="row-actions">
          ${r.status !== 'approved' ? html`<button type="button" class="btn btn-small" data-set="approved">نشر</button>` : ''}
          ${r.status !== 'hidden' ? html`<button type="button" class="btn btn-quiet btn-small danger-text" data-set="hidden">إخفاء</button>` : ''}
          <button type="button" class="btn btn-quiet btn-small" data-set="">حفظ الرد</button>
        </div></article>`) : html`<p class="empty">لا توجد تقييمات هنا.</p>`);
  };
  view.addEventListener('click', (event) => {
    const tabButton = event.target.closest('[data-tab]');
    if (tabButton) { tab = tabButton.dataset.tab; load().catch(report); return; }
    const button = event.target.closest('[data-set]');
    if (!button) return;
    const card = button.closest('[data-id]');
    const body = { reply: $('[data-reply]', card).value, ...(button.dataset.set ? { status: button.dataset.set } : {}) };
    busy(button, async () => {
      try {
        await api(`/api/admin/reviews/${card.dataset.id}`, { method: 'PATCH', body });
        toast({ approved: 'تم نشر التقييم', hidden: 'تم إخفاء التقييم' }[button.dataset.set] ?? 'تم حفظ الرد');
        await load();
      } catch (error) { report(error); }
    });
  });
  await load();
}
