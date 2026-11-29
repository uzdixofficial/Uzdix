/** Sales report for a chosen period, with a column chart and tables. */
import { html, icon, mount, paint, $, $$, toast, spinner } from '/js/ui.js';
import { money } from '/js/i18n.js';
import { api, report, pageHead } from './common.js';
import { downloadCsv } from './csv.js';

const day = (date) => date.toLocaleDateString('en-CA');
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return day(d); };
const RANGES = {
  7: ['آخر 7 أيام', () => daysAgo(6)],
  30: ['آخر 30 يوم', () => daysAgo(29)],
  month: ['هذا الشهر', () => `${day(new Date()).slice(0, 8)}01`],
  90: ['آخر 90 يوم', () => daysAgo(89)],
  year: ['هذه السنة', () => `${day(new Date()).slice(0, 4)}-01-01`],
};
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const periodName = (period) => new Intl.DateTimeFormat('ar-EG-u-nu-latn',
  period.length === 7 ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' })
  .format(new Date(`${period.length === 7 ? `${period}-01` : period}T12:00:00`));

/** The next round number above the largest value, so the axis reads cleanly. */
function niceMax(value) {
  if (value <= 0) return 100;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 5, 10].map((m) => m * step).find((m) => m >= value);
}

function columnChart(series) {
  const top = niceMax(Math.max(...series.map((p) => p.sales)));
  const last = series.length - 1;
  // Only a few dates are written under the axis; every column names itself on hover or focus.
  const ticks = new Set([0, Math.round(last / 2), last]);
  return html`<div class="chart" dir="ltr">
    <div class="chart-axis" aria-hidden="true"><span>${number.format(top)}</span><span>${number.format(top / 2)}</span><span>0</span></div>
    <div class="chart-plot">
      <div class="chart-columns">${series.map((p, i) => html`<button type="button" class="chart-column" data-point="${i}"
        aria-label="${periodName(p.period)}: ${money(p.sales)}، ${p.orders} طلب"><span class="chart-bar" data-share="${p.sales / top}"></span></button>`)}</div>
      <div class="chart-tooltip" role="status" dir="rtl" hidden></div>
    </div>
    <div class="chart-dates" aria-hidden="true">${series.map((p, i) => (ticks.has(i) ? html`<span data-at="${last ? i / last : 0}">${periodName(p.period)}</span>` : ''))}</div>
  </div>`;
}

/** Horizontal bars for a ranking. The name and value are written, so colour is never the only cue. */
function ranking(rows, { value = 'units', unit = 'قطعة', swatch = false } = {}) {
  if (!rows.length) return html`<p class="empty">لا توجد مبيعات في الفترة.</p>`;
  const max = Math.max(...rows.map((r) => r[value]));
  return html`<ol class="ranking">${rows.map((r) => html`<li>
    <span class="rank-name">${swatch ? html`<i class="dot" data-color="${r.hex}"></i> ` : ''}<bdi>${r.name}</bdi></span>
    <span class="rank-track"><span class="rank-bar" data-share="${r[value] / max}"></span></span>
    <span class="rank-value">${r[value]} ${unit}</span></li>`)}</ol>`;
}

function applySizes(scope) {
  $$('[data-share]', scope).forEach((el) => el.style.setProperty('--share', el.dataset.share));
  $$('[data-at]', scope).forEach((el) => el.style.setProperty('--at', el.dataset.at));
}

function exportCsv(data) {
  const t = data.totals;
  downloadCsv(`uzdix-report-${data.from}-${data.to}.csv`, [
    ['تقرير مبيعات Uzdix', `${data.from} - ${data.to}`], [],
    ['كل الطلبات', t.orders], ['طلبات سارية', t.validOrders], ['المبيعات (ج.م)', t.sales], ['المحصّل (ج.م)', t.collected],
    ['في الطريق للتحصيل (ج.م)', t.pending], ['الخصومات (ج.م)', t.discounts], ['رسوم التوصيل (ج.م)', t.delivery],
    ['متوسط الطلب (ج.م)', t.average], ['القطع المباعة', t.units], ['ملغي', t.cancelled], ['مرتجع', t.returned], [],
    [data.monthly ? 'الشهر' : 'اليوم', 'الطلبات', 'المبيعات', 'المحصّل'],
    ...data.series.map((p) => [p.period, p.orders, p.sales, p.collected]), [],
    ['المنتج', 'القطع', 'المبيعات'], ...data.products.map((p) => [p.name, p.units, p.sales]), [],
    ['اللون', 'القطع'], ...data.colors.map((c) => [c.name, c.units]), [],
    ['المقاس', 'القطع'], ...data.sizes.map((s) => [s.name, s.units]), [],
    ['المحافظة', 'الطلبات', 'المبيعات'], ...data.governorates.map((g) => [g.name, g.orders, g.sales]), [],
    ['كود الخصم', 'الطلبات', 'قيمة الخصم'], ...data.coupons.map((c) => [c.code, c.orders, c.discount]),
  ]);
  toast('تم تنزيل التقرير');
}

export async function reportsPage(view) {
  let data;
  let sequence = 0;
  mount(view, html`${pageHead('تقارير المبيعات', html`<button type="button" class="btn btn-quiet" data-export>${icon('download')} تصدير Excel (CSV)</button>`)}
    <form class="toolbar" data-range>
      <select name="range" aria-label="الفترة">${Object.entries(RANGES).sort(([a], [b]) => ['7', '30', 'month', '90', 'year'].indexOf(a) - ['7', '30', 'month', '90', 'year'].indexOf(b))
        .map(([k, [label]]) => html`<option value="${k}" ${k === '30' ? 'selected' : ''}>${label}</option>`)}<option value="custom">فترة مخصصة</option></select>
      <label>من<input type="date" name="from" value="${daysAgo(29)}"></label>
      <label>إلى<input type="date" name="to" value="${day(new Date())}"></label>
    </form>
    <div data-report></div>`);
  const form = $('[data-range]', view);
  const output = $('[data-report]', view);

  const load = async () => {
    const mine = ++sequence;
    mount(output, spinner('جارٍ حساب التقرير…'));
    try {
      const next = await api(`/api/admin/reports?${new URLSearchParams({ from: form.from.value, to: form.to.value })}`);
      if (mine !== sequence) return;
      data = next;
    } catch (error) {
      if (mine === sequence) mount(output, html`<p class="form-error" role="alert">${error.message}</p>`);
      return;
    }
    const t = data.totals;
    const tile = (value, label, alert = false) => html`<div class="tile${alert ? ' tile-alert' : ''}"><strong>${value}</strong><span>${label}</span></div>`;
    mount(output, html`
      <div class="tiles">${tile(money(t.sales), 'المبيعات')}${tile(money(t.collected), 'محصّل (تم التسليم)')}${tile(money(t.pending), 'في الطريق للتحصيل')}
        ${tile(t.validOrders, 'طلبات سارية')}${tile(money(t.average), 'متوسط الطلب')}${tile(t.units, 'قطعة مباعة')}
        ${tile(money(t.discounts), 'خصومات')}${tile(t.cancelled, 'طلبات ملغاة', t.cancelled > 0)}${tile(t.returned, 'مرتجعات', t.returned > 0)}</div>
      <p class="muted">المبيعات تشمل رسوم التوصيل (${money(t.delivery)}) ولا تشمل الملغي والمرتجع. الطلب يُحسب بتاريخ تقديمه.</p>
      <section class="panel"><div class="block-head"><h2>المبيعات ${data.monthly ? 'الشهرية' : 'اليومية'} (ج.م)</h2>
          <button type="button" class="btn btn-quiet btn-small" data-table aria-pressed="false">عرض كجدول</button></div>
        <div data-chart>${t.validOrders ? columnChart(data.series) : html`<p class="empty">لا توجد مبيعات في الفترة.</p>`}</div>
        <div class="table-wrap series-table" data-series hidden><table><thead><tr><th>${data.monthly ? 'الشهر' : 'اليوم'}</th><th>الطلبات</th><th>المبيعات</th><th>المحصّل</th></tr></thead>
          <tbody>${[...data.series].reverse().filter((p) => p.orders).map((p) => html`<tr><td data-th="الفترة">${periodName(p.period)}</td><td data-th="الطلبات">${p.orders}</td>
            <td data-th="المبيعات">${money(p.sales)}</td><td data-th="المحصّل">${money(p.collected)}</td></tr>`)}</tbody></table></div></section>
      <div class="report-grid">
        <section class="panel"><h2>أكثر المنتجات مبيعًا</h2>${ranking(data.products)}</section>
        <section class="panel"><h2>أكثر الألوان</h2>${ranking(data.colors, { swatch: true })}</section>
        <section class="panel"><h2>أكثر المقاسات</h2>${ranking(data.sizes)}</section>
        <section class="panel"><h2>الطلبات حسب المحافظة</h2>${ranking(data.governorates, { value: 'orders', unit: 'طلب' })}</section>
      </div>
      ${data.coupons.length ? html`<h2>أكواد الخصم المستخدمة</h2><div class="table-wrap"><table><thead><tr><th>الكود</th><th>الطلبات</th><th>قيمة الخصم</th></tr></thead>
        <tbody>${data.coupons.map((c) => html`<tr><td data-th="الكود"><bdi dir="ltr">${c.code}</bdi></td><td data-th="الطلبات">${c.orders}</td><td data-th="قيمة الخصم">${money(c.discount)}</td></tr>`)}</tbody></table></div>` : ''}`);
    paint(output);
    applySizes(output);
  };

  const showTip = (button) => {
    const tip = $('.chart-tooltip', output);
    if (!tip) return;
    if (!button) { tip.hidden = true; return; }
    const index = Number(button.dataset.point);
    const point = data.series[index];
    mount(tip, html`<strong>${money(point.sales)}</strong><span>${periodName(point.period)}، ${point.orders} طلب</span>`);
    tip.hidden = false;
    tip.style.setProperty('--at', data.series.length > 1 ? (index + 0.5) / data.series.length : 0.5);
  };
  output.addEventListener('pointerover', (e) => showTip(e.target.closest('[data-point]')));
  output.addEventListener('focusin', (e) => showTip(e.target.closest('[data-point]')));
  output.addEventListener('pointerleave', () => showTip(null));
  output.addEventListener('focusout', () => showTip(null));
  output.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-table]');
    if (!toggle) return;
    const table = $('[data-series]', output);
    table.hidden = !table.hidden;
    $('[data-chart]', output).hidden = !table.hidden;
    toggle.setAttribute('aria-pressed', String(!table.hidden));
    toggle.textContent = table.hidden ? 'عرض كجدول' : 'عرض كرسم';
  });
  form.addEventListener('change', (event) => {
    if (event.target.name === 'range') {
      if (form.range.value === 'custom') return;
      form.from.value = RANGES[form.range.value][1]();
      form.to.value = day(new Date());
    } else {
      form.range.value = 'custom';
    }
    if (form.from.value && form.to.value) load().catch(report);
  });
  $('[data-export]', view).addEventListener('click', () => (data ? exportCsv(data) : null));
  await load();
}
