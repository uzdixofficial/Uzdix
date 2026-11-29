import { $, busy, showFormError } from './ui.js';
import { request } from './api.js';

// The dashboard is Arabic only, whatever language the storefront was using.
document.documentElement.lang = 'ar';
document.documentElement.dir = 'rtl';

const form = $('form');
const otpField = $('[data-otp]');
form.addEventListener('submit', (event) => {
  event.preventDefault();
  showFormError(form, null);
  const username = form.username.value.trim();
  const password = form.password.value;
  if (!username || !password) { showFormError(form, { message: 'اكتب اسم المستخدم وكلمة المرور' }); return; }
  busy($('button', form), async () => {
    try {
      await request('/api/auth/login', { method: 'POST', body: { username, password, otp: form.otp.value } });
      location.replace('/admin');
    } catch (error) {
      if (error.code === 'otp_required') {
        otpField.hidden = false;
        form.otp.focus();
      }
      if (error.code === 'bad_otp') form.otp.select();
      showFormError(form, error);
    }
  });
});

// Someone already signed in goes straight to the dashboard.
request('/api/auth/me', { headers: { 'X-Background': '1' } }).then(() => location.replace('/admin')).catch(() => {});
