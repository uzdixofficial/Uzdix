import { html, icon, mount, paint, $, $$, busy, showFormError, toast, confirmDialog, modal } from '/js/ui.js';
import { money } from '/js/i18n.js';
import { api, session, report, pageHead, readImage, uploadImage } from './common.js';

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];

export async function productsPage(view, { query }) {
  let products = [];
  let search = '';

  const draw = () => {
    const list = products.filter((p) => `${p.name.ar} ${p.name.en}`.toLowerCase().includes(search));
    mount($('[data-list]', view), list.length ? html`<div class="table-wrap"><table>
      <thead><tr><th>المنتج</th><th>السعر</th><th>الخصم</th><th>المخزون</th><th>الظهور</th><th>إجراءات</th></tr></thead>
      <tbody>${list.map((p) => html`<tr data-id="${p.id}">
        <td data-th="المنتج"><div class="product-cell"><img src="${p.images[0]}" alt=""><div><strong>${p.name.ar}</strong><span class="muted">${p.sizes.join(' ')}</span>
          <span class="swatches">${p.colors.map((c) => html`<i class="dot" data-color="${c.hex}" title="${c.name.ar}"></i>`)}</span></div></div></td>
        <td data-th="السعر">${money(p.finalPrice)}${p.salePrice !== null ? html` <s class="muted">${money(p.price)}</s>` : ''}</td>
        <td data-th="الخصم">${p.discount ? html`<span class="badge badge-sale">${p.discount}%</span>` : '—'}</td>
        <td data-th="المخزون"><span class="stock ${p.stock === 0 ? 'out' : p.stock <= 5 ? 'low' : ''}">${p.stock === 0 ? 'نفد' : p.stock}</span>
          ${session.user.permissions.includes('inventory') ? html`<a class="block" href="#/inventory?product=${p.id}">إدارة</a>` : ''}</td>
        <td data-th="الظهور">${p.visible ? 'ظاهر' : 'مخفي'}${p.featured ? '، مميز' : ''}</td>
        <td data-th="إجراءات"><div class="row-actions"><button type="button" class="btn btn-quiet btn-small" data-edit>تعديل</button>
          <button type="button" class="btn btn-quiet btn-small danger-text" data-delete>حذف</button></div></td></tr>`)}</tbody></table></div>`
      : html`<p class="empty">${products.length ? 'لا توجد نتائج.' : 'لا توجد منتجات. أضف أول منتج.'}</p>`);
    paint(view);
  };
  const load = async () => { ({ products } = await api('/api/admin/products')); draw(); };

  mount(view, html`${pageHead('المنتجات', html`<button type="button" class="btn" data-new>${icon('plus')} إضافة منتج</button>`)}
    <div class="toolbar"><input type="search" data-search placeholder="ابحث باسم المنتج" aria-label="بحث"></div><div data-list></div>`);
  $('[data-search]', view).addEventListener('input', (e) => { search = e.target.value.trim().toLowerCase(); draw(); });
  view.addEventListener('click', async (event) => {
    if (event.target.closest('[data-new]')) { editor(null, load); return; }
    const row = event.target.closest('tr[data-id]');
    const product = row && products.find((p) => p.id === Number(row.dataset.id));
    if (!product) return;
    if (event.target.closest('[data-edit]')) editor(product, load);
    else if (event.target.closest('[data-delete]')
      && await confirmDialog(`حذف «${product.name.ar}» من المتجر؟ الطلبات السابقة تظل كما هي.`, { confirm: 'حذف المنتج' })) {
      try {
        await api(`/api/admin/products/${product.id}`, { method: 'DELETE' });
        toast('تم حذف المنتج');
        await load();
      } catch (error) { report(error); }
    }
  });
  await load();
  const wanted = products.find((p) => p.id === Number(query.get('edit')));
  if (wanted) editor(wanted, load);
  else if (query.has('new')) editor(null, load);
}

function editor(product, saved) {
  const images = [...(product?.images ?? [])];
  const colors = product ? product.colors.map((c) => ({ ...c, name: { ...c.name } }))
    : [{ name: { ar: 'أسود', en: 'Black' }, hex: '#202126', image: '' }];
  let uploading = 0;
  const canStock = session.user.permissions.includes('inventory');

  const input = (name, label, value, attrs = '') => html`<label class="field"><span>${label}</span><input name="${name}" value="${value ?? ''}" ${attrs}></label>`;
  const { element, close } = modal(html`
    <div class="modal-head"><h2>${product ? 'تعديل المنتج' : 'منتج جديد'}</h2><button type="button" class="icon-btn" data-close aria-label="إغلاق">${icon('close')}</button></div>
    <form class="editor" novalidate>
      <div class="two">${input('nameAr', 'الاسم بالعربية', product?.name.ar, html`maxlength="80"`)}${input('nameEn', 'الاسم بالإنجليزية', product?.name.en, html`maxlength="80" dir="ltr"`)}</div>
      <div class="two">
        <label class="field"><span>الوصف بالعربية</span><textarea name="descriptionAr" rows="3" maxlength="800">${product?.description.ar ?? ''}</textarea></label>
        <label class="field"><span>الوصف بالإنجليزية</span><textarea name="descriptionEn" rows="3" maxlength="800" dir="ltr">${product?.description.en ?? ''}</textarea></label></div>
      <div class="three">
        ${input('price', 'السعر الأصلي', product?.price, html`type="number" min="1" step="0.01"`)}
        ${input('salePrice', 'سعر الخصم (اتركه فارغًا بدون خصم)', product?.salePrice, html`type="number" min="1" step="0.01"`)}
        ${product ? html`<div class="field"><span>المخزون الحالي</span><p class="stock-readout"><strong>${product.stock}</strong> قطعة
            ${canStock ? html`<a href="#/inventory?product=${product.id}" data-close>إدارة الكميات</a>` : ''}</p></div>`
          : input('initialStock', 'كمية افتتاحية لكل لون ومقاس', 0, html`type="number" min="0" step="1" ${canStock ? '' : 'disabled'}`)}</div>
      <p class="muted">${product ? 'حذف لون أو مقاس يمسح كميته من المخزون.' : 'تقدر تعدّل كمية كل لون ومقاس بعد الحفظ من صفحة المخزون.'}</p>
      <p class="muted" data-discount></p>
      ${input('offerLabel', 'وسم العرض (اختياري)', product?.offerLabel, html`maxlength="30" placeholder="مثال: إصدار محدود"`)}
      <fieldset><legend>المقاسات</legend><div class="check-row">${SIZES.map((s) => html`<label class="check"><input type="checkbox" name="sizes" value="${s}" ${(product ? product.sizes.includes(s) : ['M', 'L', 'XL'].includes(s)) ? 'checked' : ''}> ${s}</label>`)}</div></fieldset>
      <fieldset><legend>صور المنتج</legend><p class="muted">الصورة الأولى هي الرئيسية. حتى 8 صور.</p>
        <div class="image-list" data-images></div>
        <label class="btn btn-quiet upload">${icon('plus')} رفع صور من الجهاز<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple data-upload></label></fieldset>
      <fieldset><legend>الألوان</legend><p class="muted">يمكن ربط صورة بكل لون لتظهر عند اختياره.</p><div data-colors></div>
        <button type="button" class="btn btn-quiet btn-small" data-add-color>${icon('plus')} إضافة لون</button></fieldset>
      <div class="check-row">
        <label class="check"><input type="checkbox" name="featured" ${product?.featured ? 'checked' : ''}> منتج مميز في الرئيسية</label>
        <label class="check"><input type="checkbox" name="visible" ${product?.visible === false ? '' : 'checked'}> ظاهر في المتجر</label></div>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="submit" class="btn">${product ? 'حفظ التعديلات' : 'إضافة المنتج'}</button><button type="button" class="btn btn-quiet" data-close>إلغاء</button></div>
    </form>`, { wide: true });

  const form = $('form', element);
  const drawImages = () => mount($('[data-images]', form), images.length ? images.map((src, i) => html`
    <figure><img src="${src}" alt="صورة ${i + 1}">
      <figcaption>${i === 0 ? html`<span class="badge">رئيسية</span>` : html`<button type="button" class="btn btn-quiet btn-small" data-main="${i}">رئيسية</button>`}
      <button type="button" class="icon-btn" data-remove-image="${i}" aria-label="حذف الصورة">${icon('trash')}</button></figcaption></figure>`)
    : html`<p class="muted">لم ترفع صورًا بعد.</p>`);
  const drawColors = () => {
    mount($('[data-colors]', form), colors.map((c, i) => html`<div class="color-row" data-index="${i}">
      <input type="color" value="${c.hex}" data-key="hex" aria-label="اللون">
      <input value="${c.name.ar}" data-key="ar" placeholder="الاسم بالعربية" aria-label="اسم اللون بالعربية" maxlength="30">
      <input value="${c.name.en}" data-key="en" placeholder="English name" aria-label="اسم اللون بالإنجليزية" dir="ltr" maxlength="30">
      <div class="color-image">${c.image ? html`<img src="${c.image}" alt=""><button type="button" class="btn btn-quiet btn-small" data-clear-color>إزالة</button>` : ''}
        <label class="btn btn-quiet btn-small upload">${c.image ? 'تغيير' : 'صورة اللون'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-color-upload></label></div>
      <button type="button" class="icon-btn" data-remove-color aria-label="حذف اللون" ${colors.length === 1 ? 'disabled' : ''}>${icon('trash')}</button></div>`));
  };
  const drawDiscount = () => {
    const price = Number(form.price.value);
    const sale = Number(form.salePrice.value);
    $('[data-discount]', form).textContent = sale && price > sale ? `نسبة الخصم: ${Math.round((1 - sale / price) * 100)}%`
      : sale && sale >= price ? 'سعر الخصم يجب أن يكون أقل من السعر الأصلي' : 'بدون خصم';
  };

  const upload = async (file) => {
    uploading += 1;
    $('[type="submit"]', form).disabled = true;
    try { return await uploadImage(await readImage(file)); } finally {
      uploading -= 1;
      $('[type="submit"]', form).disabled = uploading > 0;
    }
  };

  form.addEventListener('input', (event) => {
    if (['price', 'salePrice'].includes(event.target.name)) drawDiscount();
    const key = event.target.dataset.key;
    if (key) {
      const color = colors[Number(event.target.closest('[data-index]').dataset.index)];
      if (key === 'hex') color.hex = event.target.value;
      else color.name[key] = event.target.value;
    }
  });
  form.addEventListener('change', async (event) => {
    const target = event.target;
    if (!target.matches('input[type="file"]')) return;
    const files = [...target.files];
    // The color object is captured now because rows may be redrawn while uploading.
    const color = target.matches('[data-color-upload]') ? colors[Number(target.closest('[data-index]').dataset.index)] : null;
    target.value = '';
    showFormError(form, null);
    try {
      for (const file of files) {
        if (!color && images.length >= 8) throw new Error('الحد الأقصى 8 صور');
        const url = await upload(file);
        if (color) {
          color.image = url;
          if (!images.length) images.push(url);
          drawColors();
        } else images.push(url);
        drawImages();
      }
      toast('تم رفع الصورة');
    } catch (error) { showFormError(form, error); report(error); }
  });
  form.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const index = Number(button.closest('[data-index]')?.dataset.index);
    if (button.dataset.main) images.unshift(...images.splice(Number(button.dataset.main), 1));
    else if (button.dataset.removeImage) images.splice(Number(button.dataset.removeImage), 1);
    else if ('addColor' in button.dataset) { if (colors.length < 12) colors.push({ name: { ar: '', en: '' }, hex: '#2f45c5', image: '' }); }
    else if ('removeColor' in button.dataset) colors.splice(index, 1);
    else if ('clearColor' in button.dataset) colors[index].image = '';
    else return;
    drawImages();
    drawColors();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (uploading) return;
    showFormError(form, null);
    const body = {
      name: { ar: form.nameAr.value, en: form.nameEn.value },
      description: { ar: form.descriptionAr.value, en: form.descriptionEn.value },
      price: form.price.value, salePrice: form.salePrice.value,
      initialStock: product ? undefined : form.initialStock.value || 0,
      offerLabel: form.offerLabel.value,
      sizes: $$('[name="sizes"]:checked', form).map((c) => c.value),
      colors, images, featured: form.featured.checked, visible: form.visible.checked,
      updatedAt: product?.updatedAt,
    };
    busy($('[type="submit"]', form), async () => {
      try {
        await api(product ? `/api/admin/products/${product.id}` : '/api/admin/products', { method: product ? 'PUT' : 'POST', body });
        close();
        toast(product ? 'تم حفظ التعديلات' : 'تمت إضافة المنتج');
        await saved();
      } catch (error) { showFormError(form, error); }
    });
  });
  drawImages();
  drawColors();
  drawDiscount();
}
