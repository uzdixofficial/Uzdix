/** Shared helpers for the dashboard pages. */
import { request, ApiError } from '/js/api.js';
import { html, toast } from '/js/ui.js';

export const session = { user: null, csrf: '' };

export async function api(path, { method = 'GET', body, background = false } = {}) {
  const headers = {};
  if (method !== 'GET') headers['X-CSRF-Token'] = session.csrf;
  if (background) headers['X-Background'] = '1';
  try {
    return await request(path, { method, body: body ?? (method === 'GET' || method === 'DELETE' ? undefined : {}), headers });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) location.replace('/admin/login');
    throw error;
  }
}

export const report = (error) => {
  console.error(error);
  toast(error.message || 'حدث خطأ غير متوقع', { type: 'error' });
};

export const STATUS = {
  received: 'تم استلام الطلب', preparing: 'قيد التجهيز', ready: 'جاهز للاستلام',
  out_for_delivery: 'في الطريق إليك', delivered: 'تم التسليم', cancelled: 'ملغي', returned: 'مرتجع',
};
export const CLOSED = ['cancelled', 'returned'];
export const PERMISSION_NAMES = {
  orders: 'الطلبات والعملاء', products: 'المنتجات', inventory: 'المخزون', ads: 'الإعلانات', coupons: 'أكواد الخصم',
  reviews: 'التقييمات', support: 'خدمة العملاء', reports: 'تقارير المبيعات', logs: 'السجل',
};
export const statusPill = (status) => html`<span class="pill pill-${status}">${STATUS[status]}</span>`;
export const pageHead = (title, extra = '') => html`<div class="page-head"><h1>${title}</h1>${extra}</div>`;

/** Opens a WhatsApp chat with an Egyptian or international number. */
export function whatsappLink(phone, text = '') {
  let digits = String(phone).replace(/\D/g, '').replace(/^00/, '');
  if (/^01\d{9}$/.test(digits)) digits = `2${digits}`;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function debounce(fn, ms = 300) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

/** Reads an image file as a data URL, shrinking large photos so uploads stay fast. */
export async function readImage(file) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('اختر صورة بصيغة PNG أو JPG أو WEBP أو GIF');
  if (file.size > 15 * 1024 * 1024) throw new Error('الصورة كبيرة جدًا (الحد 15 ميجابايت قبل الضغط)');
  const asDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('تعذّرت قراءة الملف'));
    reader.readAsDataURL(blob);
  });
  let result;
  if (file.type !== 'image/gif') {
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error('الملف ليس صورة صالحة'); });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale < 1 || file.size > 1024 * 1024) {
      const canvas = Object.assign(document.createElement('canvas'), {
        width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale),
      });
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      result = canvas.toDataURL('image/webp', 0.86);
    }
    bitmap.close();
  }
  result ??= await asDataUrl(file);
  if (result.length > 5.5 * 1024 * 1024) throw new Error('حجم الصورة أكبر من 4 ميجابايت');
  return result;
}

export const uploadImage = async (dataUrl) => (await api('/api/admin/uploads', { method: 'POST', body: { dataUrl } })).url;
