const LIGHT = '#f4f4f2';
const DARK = '#16161a';
const c = (ar, en, hex, accent = LIGHT) => ({ ar, en, hex, accent });
const black = c('أسود', 'Black', '#202126');
const heather = c('رمادي', 'Heather', '#a9abb0');
const offwhite = c('أوف وايت', 'Offwhite', '#e8e5dc', DARK);
const cobalt = c('أزرق ملكي', 'Cobalt', '#2f45c5');
const olive = c('زيتي', 'Olive', '#5d6446');
const burgundy = c('نبيتي', 'Burgundy', '#6d2335');
const sand = c('بيج', 'Sand', '#c4ab86', DARK);
const navy = c('كحلي', 'Navy', '#1f2a44');

/** Sample catalogue inserted on first start so the store is not empty. Edit or delete from the dashboard. */
export const DEMO_PRODUCTS = [
  { slug: 'signature', style: 'classic', ar: 'هودي سيجنتشر', en: 'Signature Hoodie', price: 950, sale: null, stock: 200, featured: 1, sold: 96, label: '',
    descAr: 'القطعة الأساسية من Uzdix: قطن ثقيل مبطن، قَصّة مريحة، وجيب أمامي واسع.', descEn: 'The Uzdix essential: heavyweight fleece cotton, a relaxed cut and a roomy front pocket.',
    colors: [black, cobalt, heather] },
  { slug: 'oversized', style: 'oversized', ar: 'هودي أوفر سايز', en: 'Oversized Hoodie', price: 1100, sale: 880, stock: 140, featured: 1, sold: 120, label: 'الأكثر طلبًا',
    descAr: 'أكتاف نازلة وقَصّة واسعة للي بيحب الراحة الكاملة، بخامة ناعمة من جوه.', descEn: 'Dropped shoulders and a wide fit with a soft brushed inside.',
    colors: [sand, black, olive] },
  { slug: 'zip', style: 'zip', ar: 'هودي بسوستة', en: 'Full-Zip Hoodie', price: 1050, sale: null, stock: 90, featured: 1, sold: 54, label: '',
    descAr: 'سوستة معدن كاملة وجيبين جانبيين، سهل تلبسه فوق أي حاجة.', descEn: 'A full metal zip with two side pockets that layers over anything.',
    colors: [heather, navy, black] },
  { slug: 'identity', style: 'graphic', ar: 'هودي هويتك', en: 'Identity Print Hoodie', price: 990, sale: 790, stock: 110, featured: 1, sold: 83, label: 'إصدار محدود',
    descAr: 'طبعة U على الصدر بخامة لا تتشقق، لإطلالة ليها شخصية.', descEn: 'A crack-resistant U emblem on the chest for a look with character.',
    colors: [cobalt, offwhite, burgundy] },
  { slug: 'stripe', style: 'stripe', ar: 'هودي سترايب', en: 'Double Stripe Hoodie', price: 920, sale: null, stock: 150, featured: 0, sold: 37, label: '',
    descAr: 'خطين متباينين على الصدر بتصميم رياضي هادي.', descEn: 'Two contrast stripes across the chest for a quiet sporty look.',
    colors: [navy, burgundy, olive] },
  { slug: 'block', style: 'block', ar: 'هودي كولور بلوك', en: 'Colour-Block Hoodie', price: 1150, sale: 975, stock: 4, featured: 0, sold: 61, label: '',
    descAr: 'لونين في قطعة واحدة: أكمام وصدر بلون متباين.', descEn: 'Two tones in one piece with contrast sleeves and yoke.',
    colors: [black, navy] },
  { slug: 'daily', style: 'classic', ar: 'هودي يومي خفيف', en: 'Everyday Light Hoodie', price: 750, sale: 599, stock: 250, featured: 0, sold: 74, label: '',
    descAr: 'خامة أخف للأيام المعتدلة، مناسب للجامعة والشغل.', descEn: 'A lighter fabric for mild days, easy for campus and work.',
    colors: [offwhite, heather, sand] },
  { slug: 'winter', style: 'oversized', ar: 'هودي الشتا التقيل', en: 'Heavy Winter Hoodie', price: 1350, sale: null, stock: 0, featured: 0, sold: 45, label: '',
    descAr: 'بطانة مضاعفة ودفء إضافي لأبرد ليالي السنة.', descEn: 'Double lining for extra warmth on the coldest nights.',
    colors: [burgundy, black] },
];
