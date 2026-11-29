import { now } from './db.js';
import { hashPassword, randomToken } from './lib/security.js';
import { writeSettings, DEFAULT_SETTINGS } from './lib/settings.js';
import { DEMO_PRODUCTS } from './demo-data.js';
import { distributeStock, newColorId } from './lib/inventory.js';

/**
 * Creates the founder account and the demo catalogue on first start.
 * Returns the generated founder credentials only when the account was just created.
 */
export function seed(db, config) {
  let credentials = null;
  db.transaction(() => {
    if (!db.get("SELECT 1 FROM users WHERE role = 'founder'")) {
      credentials = { username: 'founder', password: `Uz-${randomToken(9)}7` };
      db.run(`INSERT INTO users (username,display_name,password_hash,role,created_at) VALUES (?,?,?,'founder',?)`,
        credentials.username, 'المؤسس', hashPassword(credentials.password), now());
    }
    if (db.get("SELECT 1 FROM settings WHERE key = 'seeded'")) return;
    writeSettings(db, { ...DEFAULT_SETTINGS, seeded: true });
    if (config.demoData === false) return;

    DEMO_PRODUCTS.forEach((p, index) => {
      const time = new Date(Date.now() - (DEMO_PRODUCTS.length - index) * 60_000).toISOString();
      const colors = p.colors.map((c) => ({
        id: newColorId(), name: { ar: c.ar, en: c.en }, hex: c.hex, image: `/assets/images/products/${p.slug}-${c.en.toLowerCase()}.svg`,
      }));
      const { lastInsertRowid } = db.run(`INSERT INTO products (name_ar,name_en,description_ar,description_en,price,sale_price,offer_label,sizes,colors,images,stock,featured,sold,created_at,updated_at)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      p.ar, p.en, p.descAr, p.descEn, p.price * 100, p.sale && p.sale * 100, p.label,
      JSON.stringify(['S', 'M', 'L', 'XL', 'XXL']), JSON.stringify(colors), JSON.stringify(colors.map((c) => c.image)),
      0, p.featured, p.sold, time, time);
      distributeStock(db, lastInsertRowid, p.stock, 'initial', 'رصيد تجريبي');
    });

    const ad = (data) => db.run(
      `INSERT INTO ads (title,description,label,link,image,placement,active,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?)`,
      data.title, data.description, data.label, data.link, data.image, data.placement, now(), now());
    ad({ title: 'توصيل مجاني للطلبات من 2000 جنيه', description: 'ضيف قطعتين أو أكتر ووفّر مصاريف الشحن.', label: 'عرض الشحن', link: '#/products', image: '', placement: 'top' });
    ad({ title: 'خصومات على الأوفر سايز', description: 'ألوان محدودة بسعر أقل لحد ما الكمية تخلص.', label: 'خصم 20%', link: '#/offers', image: '/assets/images/products/oversized-olive.svg', placement: 'middle' });
  });
  return credentials;
}
