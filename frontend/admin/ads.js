import { html, icon, mount, $, busy, showFormError, toast, confirmDialog, modal } from '/js/ui.js';
import { adMarkup } from '/js/advertisements.js';
import { api, report, pageHead, readImage, uploadImage } from './common.js';

const PLACEMENTS = { top: 'أعلى الصفحة الرئيسية', middle: 'وسط الصفحة الرئيسية', floating: 'نافذة صغيرة في الزاوية' };

const body = (ad) => ({
  title: ad.title, description: ad.description, label: ad.label, link: ad.link,
  image: ad.image, placement: ad.placement, active: ad.active,
});

export async function adsPage(view) {
  let ads = [];
  const draw = () => mount($('[data-list]', view), ads.length ? html`<ul class="ad-list">${ads.map((ad) => html`
    <li class="panel" data-id="${ad.id}">
      ${ad.image ? html`<img src="${ad.image}" alt="">` : html`<div class="no-image">إعلان نصي</div>`}
      <div><h3>${ad.title}</h3><p class="muted">${ad.description}</p>
        <p class="muted">${PLACEMENTS[ad.placement]}${ad.label ? `، الوسم: ${ad.label}` : ''}</p></div>
      <div class="row-actions">
        <label class="switch"><input type="checkbox" data-active ${ad.active ? 'checked' : ''}><span>${ad.active ? 'مفعّل' : 'متوقف'}</span></label>
        <button type="button" class="btn btn-quiet btn-small" data-edit>تعديل</button>
        <button type="button" class="btn btn-quiet btn-small danger-text" data-delete>حذف</button></div>
    </li>`)}</ul>` : html`<p class="empty">لا توجد إعلانات. أنشئ أول إعلان.</p>`);
  const load = async () => { ({ ads } = await api('/api/admin/ads')); draw(); };

  mount(view, html`${pageHead('الإعلانات', html`<button type="button" class="btn" data-new>${icon('plus')} إعلان جديد</button>`)}
    <p class="muted">يظهر في كل مكان أحدث إعلان مفعّل فقط.</p><div data-list></div>`);
  const find = (el) => ads.find((a) => a.id === Number(el.closest('[data-id]')?.dataset.id));
  view.addEventListener('change', async (event) => {
    if (!event.target.matches('[data-active]')) return;
    const ad = find(event.target);
    event.target.disabled = true;
    try {
      await api(`/api/admin/ads/${ad.id}`, { method: 'PATCH', body: { active: event.target.checked } });
      toast(event.target.checked ? 'تم تفعيل الإعلان' : 'تم إيقاف الإعلان');
    } catch (error) { report(error); }
    await load().catch(report);
  });
  view.addEventListener('click', async (event) => {
    if (event.target.closest('[data-new]')) { editor(null, load); return; }
    if (event.target.closest('[data-edit]')) editor(find(event.target), load);
    else if (event.target.closest('[data-delete]')) {
      const ad = find(event.target);
      if (!await confirmDialog(`حذف الإعلان «${ad.title}»؟`, { confirm: 'حذف الإعلان' })) return;
      try {
        await api(`/api/admin/ads/${ad.id}`, { method: 'DELETE' });
        toast('تم حذف الإعلان');
        await load();
      } catch (error) { report(error); }
    }
  });
  await load();
}

function editor(ad, saved) {
  const draft = ad ? { ...ad } : { title: '', description: '', label: '', link: '', image: '', placement: 'middle', active: true };
  // A newly chosen file stays on this device for preview and is uploaded only on publish.
  let pending = '';
  const input = (name, label, attrs) => html`<label class="field"><span>${label}</span><input name="${name}" value="${draft[name]}" ${attrs}></label>`;
  const { element, close } = modal(html`
    <div class="modal-head"><h2>${ad ? 'تعديل الإعلان' : 'إعلان جديد'}</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">${icon('close')}</button></div>
    <form class="editor" novalidate>
      ${input('title', 'عنوان الإعلان', html`maxlength="90"`)}
      <label class="field"><span>الوصف</span><textarea name="description" rows="2" maxlength="260">${draft.description}</textarea></label>
      <div class="two">${input('label', 'وسم ترويجي (اختياري)', html`maxlength="30" placeholder="خصم 20%"`)}
        ${input('link', 'رابط (اختياري)', html`dir="ltr" maxlength="300" placeholder="#/offers أو https://…"`)}</div>
      <label class="field"><span>مكان الظهور</span><select name="placement">${Object.entries(PLACEMENTS).map(([k, v]) => html`<option value="${k}" ${draft.placement === k ? 'selected' : ''}>${v}</option>`)}</select></label>
      <fieldset><legend>صورة الإعلان (اختياري)</legend><div class="actions">
        <label class="btn btn-quiet upload">${icon('plus')} اختيار صورة من الجهاز<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-file></label>
        <button type="button" class="btn btn-quiet" data-remove-image>إزالة الصورة</button></div></fieldset>
      <label class="check"><input type="checkbox" name="active" ${draft.active ? 'checked' : ''}> تفعيل الإعلان بعد الحفظ</label>
      <h3>معاينة قبل النشر</h3><div class="preview" data-preview></div>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">${ad ? 'حفظ التعديلات' : 'نشر الإعلان'}</button><button type="button" class="btn btn-quiet" data-close>إلغاء</button></div>
    </form>`, { wide: true });

  const form = $('form', element);
  const preview = () => {
    mount($('[data-preview]', form), adMarkup({ ...draft, title: draft.title || 'عنوان الإعلان', image: pending || draft.image }, { preview: true }));
    $('[data-remove-image]', form).hidden = !(pending || draft.image);
    // Links stay inert inside the preview.
    $('[data-preview] a', form)?.removeAttribute('href');
  };
  form.addEventListener('input', (event) => {
    if (event.target.type === 'file') return;
    for (const name of ['title', 'description', 'label', 'link', 'placement']) draft[name] = form.elements[name].value;
    draft.active = form.active.checked;
    preview();
  });
  form.addEventListener('change', async (event) => {
    if (!event.target.matches('[data-file]') || !event.target.files[0]) return;
    showFormError(form, null);
    try {
      pending = await readImage(event.target.files[0]);
      preview();
    } catch (error) { showFormError(form, error); }
    event.target.value = '';
  });
  form.addEventListener('click', (event) => {
    if (event.target.closest('[data-remove-image]')) { pending = ''; draft.image = ''; preview(); }
    // Closing the preview shows how the X behaves, then offers to bring it back.
    if (event.target.closest('.preview .ad-close')) {
      mount($('[data-preview]', form), html`<button type="button" class="btn btn-quiet" data-restore>تم إغلاق المعاينة، اعرضها مرة أخرى</button>`);
    }
    if (event.target.closest('[data-restore]')) preview();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    busy($('[type="submit"]', form), async () => {
      try {
        if (pending) { draft.image = await uploadImage(pending); pending = ''; }
        await api(ad ? `/api/admin/ads/${ad.id}` : '/api/admin/ads', { method: ad ? 'PUT' : 'POST', body: body(draft) });
        close();
        toast(ad ? 'تم حفظ الإعلان' : 'تم نشر الإعلان');
        await saved();
      } catch (error) { showFormError(form, error); }
    });
  });
  preview();
}
