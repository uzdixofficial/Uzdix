import { html, icon, mount, $, $$, busy, showFormError, toast, confirmDialog, modal } from '/js/ui.js';
import { dateTime } from '/js/i18n.js';
import { api, report, pageHead, PERMISSION_NAMES } from './common.js';
import { logTable } from './logs.js';

export async function activityPage(view) {
  const load = async () => {
    const [activity, logs] = await Promise.all([api('/api/founder/activity'), api('/api/admin/logs')]);
    const tile = (value, label, alert = false) => html`<div class="tile${alert ? ' tile-alert' : ''}"><strong>${value}</strong><span>${label}</span></div>`;
    mount(view, html`${pageHead('نشاط النظام', html`<button type="button" class="btn btn-quiet" data-refresh>تحديث</button>`)}
      <h2>آخر 24 ساعة</h2><div class="tiles">
        ${tile(activity.last24h.orders, 'طلبات جديدة')}${tile(activity.last24h.actions, 'إجراءات إدارية')}
        ${tile(activity.last24h.logins, 'عمليات دخول')}${tile(activity.last24h.failed, 'محاولات دخول فاشلة', activity.last24h.failed > 0)}</div>
      <h2>الجلسات المفتوحة</h2><div class="table-wrap"><table><thead><tr><th>الحساب</th><th>العنوان</th><th>الجهاز</th><th>آخر ظهور</th><th>إجراء</th></tr></thead>
        <tbody>${activity.sessions.map((s) => html`<tr><td data-th="الحساب">${s.name}</td><td data-th="العنوان"><bdi dir="ltr">${s.ip}</bdi></td>
          <td data-th="الجهاز" class="agent"><bdi dir="ltr">${s.agent}</bdi></td><td data-th="آخر ظهور">${dateTime(new Date(s.lastSeen).toISOString())}</td>
          <td data-th="إجراء">${s.role === 'founder' ? '—' : html`<button type="button" class="btn btn-quiet btn-small danger-text" data-signout="${s.userId}">إنهاء الجلسة</button>`}</td></tr>`)}</tbody></table></div>
      <h2>النشاط حسب الحساب</h2><ul class="low-list">${activity.byActor.map((a) => html`<li><strong>${a.actor}</strong><span>${a.actions} إجراء</span><span class="muted">${dateTime(a.lastAt)}</span></li>`)}</ul>
      <div class="block-head"><h2>أحدث السجلات</h2><a href="#/logs">كل السجلات</a></div>${logTable(logs.logs.slice(0, 15))}`);
  };
  view.addEventListener('click', async (event) => {
    const signout = event.target.closest('[data-signout]');
    const refresh = event.target.closest('[data-refresh]');
    try {
      if (refresh) await busy(refresh, load);
      else if (signout) {
        await api(`/api/founder/sessions/${signout.dataset.signout}`, { method: 'DELETE' });
        toast('تم إنهاء الجلسة');
        await load();
      }
    } catch (error) { report(error); }
  });
  await load();
}

export async function adminsPage(view) {
  let admins = [];
  const load = async () => {
    ({ admins } = await api('/api/founder/admins'));
    mount($('[data-list]', view), html`<div class="table-wrap"><table>
      <thead><tr><th>الحساب</th><th>الدور</th><th>الصلاحيات</th><th>الحالة</th><th>آخر دخول</th><th>إجراءات</th></tr></thead>
      <tbody>${admins.map((a) => html`<tr data-id="${a.id}">
        <td data-th="الحساب"><strong>${a.displayName}</strong><span class="muted block" dir="ltr">${a.username}</span></td>
        <td data-th="الدور">${a.role === 'founder' ? 'المؤسس' : 'مشرف'}</td>
        <td data-th="الصلاحيات">${a.role === 'founder' ? 'كل الصلاحيات' : a.permissions.map((p) => PERMISSION_NAMES[p]).join('، ') || 'لا توجد'}</td>
        <td data-th="الحالة">${a.active ? 'نشط' : 'موقوف'}${a.twoFactor ? html`<span class="muted block">تحقق بخطوتين</span>` : ''}${a.mustChangePassword ? html`<span class="muted block">كلمة مرور مؤقتة</span>` : ''}</td>
        <td data-th="آخر دخول">${a.lastLoginAt ? dateTime(a.lastLoginAt) : 'لم يدخل بعد'}</td>
        <td data-th="إجراءات">${a.role === 'founder' ? html`<a href="#/account">حسابي</a>` : html`<div class="row-actions">
          <button type="button" class="btn btn-quiet btn-small" data-edit>تعديل</button>
          <button type="button" class="btn btn-quiet btn-small danger-text" data-delete>حذف</button></div>`}</td></tr>`)}</tbody></table></div>`);
  };
  mount(view, html`${pageHead('المشرفون والصلاحيات', html`<button type="button" class="btn" data-new>${icon('plus')} إضافة مشرف</button>`)}<div data-list></div>`);
  view.addEventListener('click', async (event) => {
    if (event.target.closest('[data-new]')) { adminEditor(null, load); return; }
    const admin = admins.find((a) => a.id === Number(event.target.closest('tr[data-id]')?.dataset.id));
    if (!admin) return;
    if (event.target.closest('[data-edit]')) adminEditor(admin, load);
    else if (event.target.closest('[data-delete]')
      && await confirmDialog(`حذف حساب «${admin.displayName}»؟ ستنتهي جلساته فورًا.`, { confirm: 'حذف المشرف' })) {
      try {
        await api(`/api/founder/admins/${admin.id}`, { method: 'DELETE' });
        toast('تم حذف المشرف');
        await load();
      } catch (error) { report(error); }
    }
  });
  await load();
}

function adminEditor(admin, saved) {
  const { element, close } = modal(html`
    <div class="modal-head"><h2>${admin ? 'تعديل مشرف' : 'مشرف جديد'}</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">${icon('close')}</button></div>
    <form class="editor" novalidate>
      <label class="field"><span>اسم المستخدم (للدخول)</span><input name="username" dir="ltr" maxlength="30" autocomplete="off" value="${admin?.username ?? ''}" ${admin ? 'disabled' : ''}></label>
      <label class="field"><span>الاسم الداخلي (لا يظهر للعملاء)</span><input name="displayName" maxlength="60" value="${admin?.displayName ?? ''}"></label>
      <label class="field"><span>${admin ? 'كلمة مرور مؤقتة جديدة (اتركها فارغة للإبقاء)' : 'كلمة مرور مؤقتة'}</span><input name="password" type="text" dir="ltr" autocomplete="off" maxlength="128">
        <small class="muted">10 أحرف على الأقل. سيُطلب منه تغييرها عند الدخول.</small></label>
      <fieldset><legend>الصلاحيات</legend><div class="check-row">${Object.entries(PERMISSION_NAMES).map(([k, v]) => html`<label class="check"><input type="checkbox" name="permissions" value="${k}" ${(admin ? admin.permissions.includes(k) : !['logs', 'reports'].includes(k)) ? 'checked' : ''}> ${v}</label>`)}</div></fieldset>
      ${admin ? html`<label class="check"><input type="checkbox" name="active" ${admin.active ? 'checked' : ''}> الحساب نشط</label>` : ''}
      ${admin?.twoFactor ? html`<label class="check"><input type="checkbox" name="disableTwoFactor"> إيقاف التحقق بخطوتين (لو ضاع موبايله)</label>` : ''}
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">${admin ? 'حفظ' : 'إضافة المشرف'}</button><button type="button" class="btn btn-quiet" data-close>إلغاء</button></div>
    </form>`);
  const form = $('form', element);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    const body = {
      displayName: form.displayName.value,
      password: form.password.value,
      permissions: $$('[name="permissions"]:checked', form).map((c) => c.value),
      ...(admin ? { active: form.active.checked, disableTwoFactor: !!form.elements.disableTwoFactor?.checked } : { username: form.username.value }),
    };
    busy($('[type="submit"]', form), async () => {
      try {
        await api(admin ? `/api/founder/admins/${admin.id}` : '/api/founder/admins', { method: admin ? 'PATCH' : 'POST', body });
        close();
        toast(admin ? 'تم حفظ التعديلات' : 'تمت إضافة المشرف');
        await saved();
      } catch (error) { showFormError(form, error); }
    });
  });
}
