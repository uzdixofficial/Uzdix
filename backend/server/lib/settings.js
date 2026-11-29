import { DEFAULT_PAGES, DEFAULT_SIZE_GUIDE } from './content.js';
import { shippingTable } from './governorates.js';

export const DEFAULT_SETTINGS = {
  deliveryFee: 70,
  // A colour/size with this quantity or less is flagged in the inventory dashboard.
  lowStockThreshold: 3,
  freeDeliveryFrom: 2000,
  contactPhone: '',
  contactEmail: 'uzdix.official@gmail.com',
  contactAddress: 'القاهرة، مصر',
  whatsapp: '',
  instagram: 'https://www.instagram.com/uzdix.official/',
  facebook: 'https://www.facebook.com/people/Uzdix/61597135226321/',
  tiktok: 'https://www.tiktok.com/@uzdix.eg',
  announcement: 'الدفع عند الاستلام فقط — اطلب دلوقتي وادفع لما يوصلك',
  // When on, an order cannot move past "received" until someone confirms it with the customer.
  requireConfirmation: false,
  // Per governorate: { code: { fee: number|null, enabled: boolean } }. Missing means the general fee.
  shipping: {},
  pages: DEFAULT_PAGES,
  sizeGuide: DEFAULT_SIZE_GUIDE,
  telegramEnabled: false,
  telegramToken: '',
  telegramChatId: '',
};

export function readSettings(db) {
  const stored = Object.fromEntries(db.all('SELECT key, value FROM settings').map((r) => [r.key, JSON.parse(r.value)]));
  // Pages are merged one by one so a page added in an update appears next to the ones already edited.
  return { ...DEFAULT_SETTINGS, ...stored, pages: { ...DEFAULT_SETTINGS.pages, ...stored.pages } };
}

export function writeSettings(db, values) {
  for (const [key, value] of Object.entries(values)) {
    db.run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key, JSON.stringify(value));
  }
}

const PUBLIC_KEYS = ['deliveryFee', 'freeDeliveryFrom', 'contactPhone', 'contactEmail', 'contactAddress', 'whatsapp',
  'instagram', 'facebook', 'tiktok', 'announcement', 'pages'];

/** What shoppers receive. Anything not listed here (secrets, internal thresholds) never leaves the server. */
export function publicSettings(db) {
  const all = readSettings(db);
  return {
    ...Object.fromEntries(PUBLIC_KEYS.map((key) => [key, all[key]])),
    sizeGuide: all.sizeGuide.enabled ? all.sizeGuide : null,
    governorates: shippingTable(all).filter((g) => g.enabled).map(({ code, ar, en, fee }) => ({ code, ar, en, fee })),
  };
}
