import { html, icon, mount, $, $$, busy, showFormError, toast, spinner } from '/js/ui.js';
import { money, dateTime } from '/js/i18n.js';
import { api, session, report, STATUS, statusPill, pageHead } from './common.js';
import { ordersPage, orderPage } from './orders.js';
import { productsPage } from './products.js';
import { adsPage } from './ads.js';
import { supportPage } from './support.js';
import { logsPage } from './logs.js';
import { inventoryPage } from './inventory.js';
import { customersPage } from './customers.js';
import { couponsPage } from './coupons.js';
import { reviewsPage } from './reviews.js';
import { reportsPage } from './reports.js';
import { twoFactorPanel } from './account-security.js';

document.documentElement.lang = 'ar';
document.documentElement.dir = 'rtl';

const view = $('#view');
const can = (permission) => session.user.permissions.includes(permission);
// The founder module is only requested (and only served) for the founder account.
const founderPage = (name, file = 'founder') => async (...args) => (await import(`./${file}.js`))[name](...args);

const PAGES = [
  { path: 'overview', label: 'نظرة عامة', icon: 'grid', page: overviewPage },
  { path: 'orders', label: 'الطلبات', icon: 'box', page: ordersPage, detail: orderPage, permission: 'orders' },
  { path: 'customers', label: 'العملاء', icon: 'users', page: customersPage, permission: 'orders' },
  { path: 'reports', label: 'تقارير المبيعات', icon: 'chart', page: reportsPage, permission: 'reports' },
  { path: 'products', label: 'المنتجات', icon: 'shirt', page: productsPage, permission: 'products' },
  { path: 'inventory', label: 'المخزون', icon: 'layers', page: inventoryPage, permission: 'inventory' },
  { path: 'ads', label: 'الإعلانات', icon: 'tag', page: adsPage, permission: 'ads' },
  { path: 'coupons', label: 'أكواد الخصم', icon: 'ticket', page: couponsPage, permission: 'coupons' },
  { path: 'reviews', label: 'التقييمات', icon: 'star', page: reviewsPage, permission: 'reviews' },
  { path: 'support', label: 'خدمة العملاء', icon: 'chat', page: supportPage, detail: supportPage, permission: 'support' },
  { path: 'logs', label: 'السجل والنشاط', icon: 'list', page: logsPage, permission: 'logs' },
  { path: 'activity', label: 'نشاط النظام', icon: 'crown', page: founderPage('activityPage'), permission: 'founder' },
  { path: 'admins', label: 'المشرفون والصلاحيات', icon: 'users', page: founderPage('adminsPage'), permission: 'founder' },
  { path: 'settings', label: 'إعدادات الموقع', icon: 'gear', page: founderPage('settingsPage', 'founder-settings'), permission: 'founder' },
  { path: 'account', label: 'حسابي', icon: 'shield', page: accountPage },
];
const allowed = () => PAGES.filter((p) => !p.permission || can(p.permission));

// ───── Overview ─────
async function overviewPage(target) {
  let alive = true;
  let timer;
  let shown = '';
  const load = async (background = false) => {
    const data = await api('/api/admin/overview', { background });
    if (!alive) return;
    const signature = JSON.stringify(data);
    if (signature === shown) return;
    shown = signature;
    const tile = (href, value, label, extra = '') => html`<a class="tile ${extra}" href="${href}"><strong>${value}</strong><span>${label}</span></a>`;
    mount(target, html`${pageHead(`أهلًا، ${session.user.displayName}`)}
      <div class="tiles">
        ${data.orders ? [tile('#/orders?status=unconfirmed', data.orders.unconfirmed, 'طلبات في انتظار التأكيد', data.orders.unconfirmed ? 'tile-alert' : ''),
          tile('#/orders', data.orders.total, 'كل الطلبات'), tile('#/orders', money(data.orders.value), 'قيمة الطلبات السارية'), tile('#/orders?status=delivered', money(data.orders.collected), 'محصّل (تم التسليم)')] : ''}
        ${data.support ? tile('#/support', data.support.unread, 'محادثات غير مقروءة', data.support.unread ? 'tile-alert' : '') : ''}
        ${data.products ? tile('#/products', data.products.total, 'منتج') : ''}
        ${data.ads ? tile('#/ads', data.ads.active, 'إعلان مفعّل') : ''}
        ${data.reviews ? tile('#/reviews', data.reviews.pending, 'تقييم في انتظار المراجعة', data.reviews.pending ? 'tile-alert' : '') : ''}
        ${data.inventory ? [tile('#/inventory', data.inventory.units, 'قطعة في المخزون'),
          tile('#/inventory?state=out', data.inventory.out, 'أصناف نفدت', data.inventory.out ? 'tile-alert' : ''),
          tile('#/inventory?state=low', data.inventory.low, 'أصناف منخفضة', data.inventory.low ? 'tile-alert' : ''),
          tile('#/inventory?tab=requests', data.inventory.requests, 'طلبات «بلّغني لما يتوفر»', data.inventory.requests ? 'tile-alert' : '')] : ''}
      </div>
      ${data.orders ? html`<h2>الطلبات حسب الحالة</h2>
        <div class="tiles">${Object.entries(data.orders.counts).map(([s, n]) => tile(`#/orders?status=${s}`, n, STATUS[s]))}</div>
        <h2>أحدث الطلبات</h2>
        ${data.orders.recent.length ? html`<div class="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>العميل</th><th>الإجمالي</th><th>الحالة</th><th>التاريخ</th></tr></thead>
          <tbody>${data.orders.recent.map((o) => html`<tr><td data-th="رقم الطلب"><a href="#/orders/${o.code}" dir="ltr">${o.code}</a></td><td data-th="العميل">${o.customer}</td>
          <td data-th="الإجمالي">${money(o.total)}</td><td data-th="الحالة">${statusPill(o.status)}</td><td data-th="التاريخ">${dateTime(o.createdAt)}</td></tr>`)}</tbody></table></div>`
          : html`<p class="empty">لا توجد طلبات بعد. أول طلب من المتجر سيظهر هنا.</p>`}` : ''}
      ${data.inventory?.attention.length ? html`<div class="block-head"><h2>أصناف محتاجة إضافة</h2><a href="#/inventory?state=attention">كل الأصناف</a></div>
        <ul class="low-list">${data.inventory.attention.map((v) => html`
        <li><a href="#/inventory?product=${v.productId}">${v.name}</a><span>${v.color}، <bdi>${v.size}</bdi></span>
        <span class="stock ${v.quantity ? 'low' : 'out'}">${v.quantity ? `باقي ${v.quantity}` : 'نفد'}</span></li>`)}</ul>` : ''}`);
  };
  await load();
  timer = setInterval(() => load(true).catch(() => {}), 10_000);
  return () => { alive = false; clearInterval(timer); };
}

// ───── Account & password ─────
function passwordForm({ forced }) {
  return html`<form class="panel account" novalidate>
    ${forced ? html`<h2>غيّر كلمة المرور المؤقتة</h2><p class="muted">لازم تختار كلمة مرور خاصة بك قبل استخدام اللوحة.</p>` : html`<h2>تغيير كلمة المرور</h2>`}
    <label class="field"><span>كلمة المرور الحالية</span><input type="password" name="current" autocomplete="current-password" dir="ltr"></label>
    <label class="field"><span>كلمة المرور الجديدة</span><input type="password" name="next" autocomplete="new-password" dir="ltr"><small class="muted">10 أحرف على الأقل، حروف وأرقام.</small></label>
    <label class="field"><span>تأكيد كلمة المرور الجديدة</span><input type="password" name="confirm" autocomplete="new-password" dir="ltr"></label>
    <p class="form-error" role="alert"></p>
    <button class="btn" type="submit">حفظ كلمة المرور</button>
  </form>`;
}

function bindPasswordForm(target, done) {
  const form = $('form', target);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError(form, null);
    if (form.elements.next.value !== form.confirm.value) {
      showFormError(form, { message: 'كلمتا المرور غير متطابقتين', fields: { confirm: 1 } });
      return;
    }
    busy($('button', form), async () => {
      try {
        const data = await api('/api/auth/password', { method: 'POST', body: { current: form.current.value, next: form.elements.next.value } });
        Object.assign(session, { user: data.user, csrf: data.csrfToken });
        form.reset();
        toast('تم تغيير كلمة المرور');
        done?.();
      } catch (error) { showFormError(form, error); }
    });
  });
}

function accountPage(target) {
  mount(target, html`${pageHead('حسابي')}<div class="stack"><div data-password>${passwordForm({ forced: false })}</div><div data-two-factor></div></div>`);
  bindPasswordForm($('[data-password]', target));
  twoFactorPanel($('[data-two-factor]', target));
}

// ───── Shell ─────
const nav = $('#dash-nav');
const overlay = $('#admin-overlay');
const toggle = $('#nav-toggle');
const setNav = (open) => {
  nav.classList.toggle('open', open);
  overlay.classList.toggle('show', open);
  toggle.setAttribute('aria-expanded', String(open));
};
toggle.addEventListener('click', () => setNav(!nav.classList.contains('open')));
overlay.addEventListener('click', () => setNav(false));
nav.addEventListener('click', (e) => { if (e.target.closest('a')) setNav(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setNav(false); });
mount(toggle, icon('menu'));

const themeButton = $('#theme-button');
const drawTheme = () => mount(themeButton, icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'));
themeButton.addEventListener('click', () => {
  const root = document.documentElement;
  root.classList.add('theming');
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('uzdix.theme', root.dataset.theme); } catch { /* private mode */ }
  drawTheme();
  setTimeout(() => root.classList.remove('theming'), 450);
});
drawTheme();

$('#logout').addEventListener('click', (event) => busy(event.currentTarget, async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' });
    location.replace('/admin/login');
  } catch (error) { report(error); }
}));

let cleanup = null;
let visit = 0;

async function navigate() {
  const current = ++visit;
  cleanup?.();
  cleanup = null;
  $$('dialog').forEach((d) => d.close());
  const [path, search = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name = 'overview', id] = path.split('/');
  const target = document.createElement('div');
  target.className = 'view-page';
  view.replaceChildren(target);
  window.scrollTo(0, 0);

  if (session.user.mustChangePassword) {
    $('#menu').replaceChildren();
    mount(target, passwordForm({ forced: true }));
    bindPasswordForm(target, () => { drawMenu(); location.hash = '#/overview'; navigate(); });
    return;
  }

  const route = allowed().find((p) => p.path === (name || 'overview'));
  $$('#menu a').forEach((a) => {
    if (a.dataset.path === route?.path) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (!route) {
    mount(target, html`<div class="state"><h2>هذه الصفحة غير متاحة لحسابك</h2><a class="btn" href="#/overview">العودة للرئيسية</a></div>`);
    return;
  }
  mount(target, spinner('جارٍ التحميل…'));
  try {
    const page = id && route.detail ? route.detail : route.page;
    const done = await page(target, { id, query: new URLSearchParams(search) });
    if (current !== visit) done?.();
    else cleanup = done ?? null;
  } catch (error) {
    if (current !== visit) return;
    console.error(error);
    mount(target, html`<div class="state" role="alert"><h2>تعذّر تحميل الصفحة</h2><p>${error.message}</p><button type="button" class="btn" data-retry>حاول مرة أخرى</button></div>`);
    $('[data-retry]', target).addEventListener('click', navigate);
  }
}

function drawMenu() {
  mount($('#menu'), allowed().map((p) => html`<a href="#/${p.path}" data-path="${p.path}">${icon(p.icon)}<span>${p.label}</span>
    ${p.path === 'support' ? html`<span class="count" id="unread" hidden></span>` : ''}</a>`));
}

// Keeps the unread badge current and marks this staff member as online for customers.
async function heartbeat() {
  try {
    const data = await api('/api/admin/overview', { background: true });
    const badge = $('#unread');
    if (badge) {
      badge.textContent = data.support?.unread ?? 0;
      badge.hidden = !data.support?.unread;
    }
  } catch { /* handled by the page in view */ }
}

async function start() {
  try {
    const data = await api('/api/auth/me');
    Object.assign(session, { user: data.user, csrf: data.csrfToken });
  } catch (error) {
    mount(view, html`<div class="state"><h2>${error.message}</h2><a class="btn" href="/admin/login">تسجيل الدخول</a></div>`);
    return;
  }
  $('#me-name').textContent = session.user.displayName;
  $('#me-role').textContent = session.user.role === 'founder' ? 'صلاحيات كاملة' : 'مشرف';
  if (!session.user.mustChangePassword) drawMenu();
  window.addEventListener('hashchange', navigate);
  await navigate();
  heartbeat();
  setInterval(heartbeat, 12_000);
}
start();
