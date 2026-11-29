/** Site settings, split into sections. Served to the Founder account only. */
import { html, mount, $, $$, busy, showFormError, toast, confirmDialog, modal } from '/js/ui.js';
import { dateTime } from '/js/i18n.js';
import { api, pageHead, report } from './common.js';

const TABS = [['general', 'عام'], ['shipping', 'الشحن'], ['content', 'الصفحات والمقاسات'], ['notifications', 'الإشعارات'], ['backups', 'النسخ الاحتياطي']];
const PAGE_NAMES = { about: 'مين إحنا', shipping: 'الشحن والتوصيل', returns: 'الاستبدال والاسترجاع', privacy: 'الخصوصية', materials: 'الخامة والعناية (فاضية = مش ظاهرة للعملاء)' };
const saveRow = (label = 'حفظ') => html`<p class="form-error" role="alert"></p><button type="submit" class="btn">${label}</button>`;

/** Sends a form once per click and shows the server's message when something is wrong. */
function onSubmit(form, task) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    busy($('[type="submit"]', form), () => task(form).catch((error) => showFormError(form, error)));
  });
}

const sections = {
  general(view, { settings }) {
    const field = (name, label, attrs = '') => html`<label class="field"><span>${label}</span><input name="${name}" value="${settings[name]}" ${attrs}></label>`;
    mount(view, html`<form class="panel editor settings" novalidate>
      <div class="two">${field('deliveryFee', 'رسوم التوصيل العامة (ج.م)', html`type="number" min="0" step="0.01"`)}
        ${field('freeDeliveryFrom', 'توصيل مجاني من (0 للإلغاء)', html`type="number" min="0" step="0.01"`)}</div>
      ${field('lowStockThreshold', 'تنبيه المخزون المنخفض: عند هذه الكمية أو أقل للّون والمقاس', html`type="number" min="1" step="1"`)}
      <label class="check"><input type="checkbox" name="requireConfirmation" ${settings.requireConfirmation ? 'checked' : ''}> لا يبدأ تجهيز أي طلب قبل تأكيده مع العميل</label>
      ${field('announcement', 'الشريط أعلى المتجر (فارغ لإخفائه)', html`maxlength="140"`)}
      <div class="two">${field('contactPhone', 'هاتف التواصل (فارغ لإخفائه)', html`dir="ltr" maxlength="30"`)}${field('whatsapp', 'رقم واتساب بكود الدولة (فارغ لإخفائه)', html`dir="ltr" maxlength="20" placeholder="201012345678"`)}</div>
      ${field('contactEmail', 'البريد الإلكتروني', html`dir="ltr" maxlength="80"`)}
      ${field('contactAddress', 'العنوان', html`maxlength="120"`)}
      ${field('instagram', 'رابط إنستجرام', html`dir="ltr"`)}${field('facebook', 'رابط فيسبوك', html`dir="ltr"`)}${field('tiktok', 'رابط تيك توك', html`dir="ltr"`)}
      ${saveRow('حفظ الإعدادات')}</form>`);
    onSubmit($('form', view), async (form) => {
      const body = Object.fromEntries(new FormData(form));
      body.requireConfirmation = form.requireConfirmation.checked;
      await api('/api/founder/settings', { method: 'PUT', body });
      toast('تم حفظ الإعدادات');
    });
  },

  shipping(view, { settings, governorates }) {
    mount(view, html`<form class="panel settings" novalidate>
      <p class="muted">اترك الرسوم فارغة لتطبيق الرسوم العامة (${settings.deliveryFee} ج.م). شيل العلامة عن المحافظة اللي مش بتوصل لها.</p>
      <div class="area-list">${governorates.map((g) => html`<div class="area" data-area="${g.code}">
        <label class="check"><input type="checkbox" data-enabled ${g.enabled ? 'checked' : ''}> ${g.ar}</label>
        <input type="number" min="0" step="0.01" data-fee value="${g.custom ?? ''}" placeholder="${settings.deliveryFee}" aria-label="رسوم ${g.ar}"></div>`)}</div>
      ${saveRow('حفظ الشحن')}</form>`);
    onSubmit($('form', view), async (form) => {
      const areas = Object.fromEntries($$('[data-area]', form).map((row) => [row.dataset.area,
        { enabled: $('[data-enabled]', row).checked, fee: $('[data-fee]', row).value }]));
      await api('/api/founder/shipping', { method: 'PUT', body: { areas } });
      toast('تم حفظ إعدادات الشحن');
    });
  },

  content(view, { settings }) {
    const guide = settings.sizeGuide;
    const row = (r = {}) => html`<div class="size-row">${[['size', 'المقاس'], ['chest', 'عرض الصدر'], ['length', 'الطول'], ['sleeve', 'طول الكم']]
      .map(([key, label]) => html`<input data-cell="${key}" value="${r[key] ?? ''}" maxlength="20" aria-label="${label}" placeholder="${label}" dir="ltr">`)}
      <button type="button" class="btn btn-quiet btn-small danger-text" data-remove-row>حذف</button></div>`;
    mount(view, html`<form class="stack settings" novalidate>
      <p class="muted">النصوص دي مسودة مبدئية. راجعها وعدّلها حسب شغلك قبل النشر، خصوصًا سياسة الاسترجاع.</p>
      ${Object.entries(PAGE_NAMES).map(([key, name]) => html`<details class="panel"><summary>${name}</summary>
        <label class="field"><span>بالعربي</span><textarea name="${key}_ar" rows="8" maxlength="6000">${settings.pages[key].ar}</textarea></label>
        <label class="field"><span>بالإنجليزي</span><textarea name="${key}_en" rows="8" maxlength="6000" dir="ltr">${settings.pages[key].en}</textarea></label></details>`)}
      <section class="panel"><h2>دليل المقاسات</h2>
        <p class="muted">الأرقام الموجودة أمثلة. اكتب مقاسات القطع الحقيقية بالسنتيمتر قبل ما تظهر الجدول للعملاء.</p>
        <label class="check"><input type="checkbox" name="guideEnabled" ${guide.enabled ? 'checked' : ''}> إظهار دليل المقاسات في صفحة المنتج</label>
        <div class="size-rows" data-rows><div class="size-row size-row-head" aria-hidden="true"><span>المقاس</span><span>عرض الصدر</span><span>الطول</span><span>طول الكم</span><span></span></div>${guide.rows.map(row)}</div>
        <button type="button" class="btn btn-quiet btn-small" data-add-row>إضافة مقاس</button>
        <div class="two"><label class="field"><span>ملاحظة بالعربي</span><input name="note_ar" maxlength="200" value="${guide.note.ar}"></label>
          <label class="field"><span>ملاحظة بالإنجليزي</span><input name="note_en" maxlength="200" value="${guide.note.en}" dir="ltr"></label></div></section>
      <div>${saveRow('حفظ الصفحات والمقاسات')}</div></form>`);
    const form = $('form', view);
    form.addEventListener('click', (event) => {
      if (event.target.closest('[data-remove-row]')) event.target.closest('.size-row').remove();
      if (event.target.closest('[data-add-row]')) {
        const holder = document.createElement('template');
        holder.innerHTML = String(row());
        $('[data-rows]', form).append(holder.content);
      }
    });
    onSubmit(form, async () => {
      const pages = Object.fromEntries(Object.keys(PAGE_NAMES).map((key) => [key, { ar: form.elements[`${key}_ar`].value, en: form.elements[`${key}_en`].value }]));
      const rows = $$('.size-row:not(.size-row-head)', form).map((el) => Object.fromEntries($$('[data-cell]', el).map((i) => [i.dataset.cell, i.value])));
      await api('/api/founder/content', { method: 'PUT', body: { pages, sizeGuide: {
        enabled: form.guideEnabled.checked, rows, note: { ar: form.note_ar.value, en: form.note_en.value },
      } } });
      toast('تم الحفظ');
    });
  },

  notifications(view, { settings }, reload) {
    mount(view, html`<form class="panel editor settings" novalidate><h2>إشعارات تليجرام</h2>
      <p class="muted">يوصلك تنبيه فوري مع كل طلب جديد ومحادثة جديدة وتقييم جديد. الرسائل لا تحتوي على هاتف العميل أو عنوانه.</p>
      <ol class="howto">
        <li>افتح تليجرام وابحث عن <bdi dir="ltr">@BotFather</bdi>، وابعت <bdi dir="ltr">/newbot</bdi> واتبع الخطوات، ثم انسخ رمز البوت.</li>
        <li>افتح البوت الجديد وابعتله أي رسالة.</li>
        <li>افتح في المتصفح <bdi dir="ltr">https://api.telegram.org/bot&lt;الرمز&gt;/getUpdates</bdi> وانسخ الرقم الموجود بعد <bdi dir="ltr">"chat":{"id":</bdi></li>
      </ol>
      <label class="field"><span>رمز البوت ${settings.telegramTokenSet ? '(محفوظ، اتركه فارغًا للإبقاء عليه)' : ''}</span><input name="token" type="password" dir="ltr" autocomplete="off" maxlength="90"></label>
      <label class="field"><span>رقم المحادثة (Chat ID)</span><input name="chatId" dir="ltr" maxlength="40" value="${settings.telegramChatId}"></label>
      <label class="check"><input type="checkbox" name="enabled" ${settings.telegramEnabled ? 'checked' : ''}> تفعيل الإشعارات</label>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">حفظ</button><button type="button" class="btn btn-quiet" data-test>إرسال رسالة تجربة</button>
        ${settings.telegramTokenSet ? html`<button type="button" class="btn btn-quiet danger-text" data-clear>مسح بيانات البوت</button>` : ''}</div></form>`);
    const form = $('form', view);
    const values = () => ({ token: form.token.value, chatId: form.chatId.value, enabled: form.enabled.checked });
    onSubmit(form, async () => {
      await api('/api/founder/notifications', { method: 'PUT', body: values() });
      toast('تم حفظ إعدادات الإشعارات');
      await reload();
    });
    form.addEventListener('click', async (event) => {
      const test = event.target.closest('[data-test]');
      if (test) {
        showFormError(form, null);
        await busy(test, () => api('/api/founder/notifications/test', { method: 'POST', body: values() })
          .then(() => toast('اتبعتت رسالة تجربة، شوف تليجرام')).catch((error) => showFormError(form, error)));
        return;
      }
      if (event.target.closest('[data-clear]') && await confirmDialog('مسح رمز البوت وإيقاف الإشعارات؟', { confirm: 'مسح' })) {
        await api('/api/founder/notifications', { method: 'PUT', body: { clear: true } }).then(() => { toast('تم المسح'); return reload(); }).catch(report);
      }
    });
  },

  async backups(view) {
    const KINDS = { auto: 'تلقائية', manual: 'يدوية', 'before-restore': 'قبل استرجاع', 'before-reset': 'قبل مسح البيانات التجريبية' };
    const size = (bytes) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);
    const draw = ({ backups }) => mount(view, html`<div class="stack"><section class="panel">
        <div class="block-head"><h2>النسخ الاحتياطية</h2><button type="button" class="btn" data-backup>خد نسخة دلوقتي</button></div>
        <p>السيرفر بياخد نسخة تلقائية من قاعدة البيانات والصور مرة كل يوم وهو شغال، وبيحتفظ بآخر 14.</p>
        <p class="muted">النسخ محفوظة على نفس الجهاز في <bdi dir="ltr">backend/data/backups</bdi>، فانقل نسخة من وقت للتاني لمكان تاني (فلاشة أو تخزين سحابي).
          للاسترجاع: اقفل السيرفر ثم شغّل <bdi dir="ltr">npm run restore -- اسم-النسخة</bdi></p></section>
      ${backups.length ? html`<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>النوع</th><th>الوقت</th><th>الحجم</th></tr></thead>
        <tbody>${backups.map((b) => html`<tr><td data-th="الاسم"><bdi dir="ltr">${b.name}</bdi></td><td data-th="النوع">${KINDS[b.kind]}</td>
          <td data-th="الوقت">${dateTime(b.createdAt)}</td><td data-th="الحجم"><bdi dir="ltr">${size(b.size)}</bdi></td></tr>`)}</tbody></table></div>`
        : html`<p class="empty">لا توجد نسخ بعد.</p>`}</div>`);
    view.onclick = (event) => {
      const button = event.target.closest('[data-backup]');
      if (button) busy(button, () => api('/api/founder/backups', { method: 'POST' }).then((data) => { draw(data); toast('تم أخذ نسخة'); }).catch(report));
    };
    draw(await api('/api/founder/backups'));
  },
};

export async function settingsPage(view, { query }) {
  let tab = sections[query.get('tab')] ? query.get('tab') : 'general';
  let sequence = 0;
  mount(view, html`${pageHead('إعدادات الموقع')}
    <div class="tabs inventory-tabs" role="group" aria-label="أقسام الإعدادات">${TABS.map(([k, v]) => html`<button type="button" data-tab="${k}">${v}</button>`)}</div>
    <div data-section></div>`);
  const show = async () => {
    const mine = ++sequence;
    $$('[data-tab]', view).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
    const data = tab === 'backups' ? null : await api('/api/founder/settings');
    if (mine !== sequence) return;
    // A fresh node per section drops the previous section's listeners.
    const section = document.createElement('div');
    $('[data-section]', view).replaceChildren(section);
    await sections[tab](section, data, show);
  };
  view.addEventListener('click', (event) => {
    const button = event.target.closest('[data-tab]');
    if (!button || button.dataset.tab === tab) return;
    tab = button.dataset.tab;
    history.replaceState(null, '', `#/settings?tab=${tab}`);
    show().catch(report);
  });
  await show();
}
