/** Two-step sign-in on the account page. */
import { html, mount, $, busy, showFormError, toast } from '/js/ui.js';
import { api, session } from './common.js';

export function twoFactorPanel(target) {
  const bind = (submit) => {
    const form = $('form', target);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      showFormError(form, null);
      busy($('[type="submit"]', form), () => submit(form).catch((error) => showFormError(form, error)));
    });
  };
  const password = html`<label class="field"><span>كلمة المرور الحالية</span><input type="password" name="password" autocomplete="current-password" dir="ltr"></label>`;
  const code = (label) => html`<label class="field"><span>${label}</span><input name="code" inputmode="numeric" autocomplete="one-time-code" dir="ltr" maxlength="20"></label>`;
  const actions = (label, danger = false) => html`<p class="form-error" role="alert"></p><button type="submit" class="btn${danger ? ' btn-danger' : ''}">${label}</button>`;

  const off = () => {
    mount(target, html`<form class="panel account" novalidate><h2>التحقق بخطوتين</h2>
      <p class="muted">بعد التفعيل هتحتاج مع كلمة المرور رمزًا من تطبيق مصادقة (Google Authenticator أو Microsoft Authenticator) على موبايلك.</p>
      ${password}${actions('ابدأ التفعيل')}</form>`);
    bind(async (form) => scan(await api('/api/auth/2fa/setup', { method: 'POST', body: { password: form.password.value } })));
  };

  const scan = ({ secret, uri }) => {
    mount(target, html`<form class="panel account" novalidate><h2>أضف الحساب في التطبيق</h2>
      <p>افتح تطبيق المصادقة، اختار «إضافة حساب» ثم «إدخال مفتاح الإعداد»، واكتب المفتاح ده:</p>
      <p class="secret" dir="ltr" data-secret>${secret.match(/.{1,4}/g).join(' ')}</p>
      <p class="muted">النوع: حسب الوقت (Time based). لو بتفتح اللوحة من الموبايل نفسه: <a href="${uri}">افتح في تطبيق المصادقة</a>.</p>
      ${code('الرمز المكوّن من 6 أرقام الظاهر في التطبيق')}${actions('تفعيل')}</form>`);
    bind(async (form) => {
      const { recoveryCodes } = await api('/api/auth/2fa/enable', { method: 'POST', body: { code: form.code.value } });
      session.user.twoFactor = true;
      codes(recoveryCodes);
    });
  };

  const codes = (list) => {
    mount(target, html`<section class="panel account"><h2>اكتب رموز الطوارئ دي واحفظها</h2>
      <p>لو الموبايل ضاع، كل رمز منها يدخلك مرة واحدة. <strong>مش هتظهر تاني.</strong></p>
      <ol class="recovery" dir="ltr">${list.map((c) => html`<li>${c}</li>`)}</ol>
      <div class="actions"><button type="button" class="btn btn-quiet" data-copy>نسخ الرموز</button><button type="button" class="btn" data-done>حفظتها</button></div></section>`);
    $('[data-copy]', target).addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(list.join('\n')); toast('تم النسخ'); } catch { toast('انسخها يدويًا', { type: 'error' }); }
    });
    $('[data-done]', target).addEventListener('click', on);
  };

  const on = () => {
    mount(target, html`<form class="panel account" novalidate><h2>التحقق بخطوتين <span class="pill state-on">مفعّل</span></h2>
      <p class="muted">لإيقافه أدخل كلمة المرور ورمزًا من التطبيق (أو رمز طوارئ).</p>
      ${password}${code('رمز التحقق')}${actions('إيقاف التحقق بخطوتين', true)}</form>`);
    bind(async (form) => {
      await api('/api/auth/2fa/disable', { method: 'POST', body: { password: form.password.value, code: form.code.value } });
      session.user.twoFactor = false;
      toast('تم إيقاف التحقق بخطوتين');
      off();
    });
  };

  if (session.user.twoFactor) on(); else off();
}
