import { storage } from './ui.js';

const dictionary = {
  ar: {
    home: 'الرئيسية', products: 'المنتجات', offers: 'العروض', track: 'تتبع الطلب', support: 'خدمة العملاء', cart: 'السلة',
    comma: '،', menu: 'فتح القائمة', closeMenu: 'إغلاق القائمة', theme: 'تبديل المظهر', language: 'English', skip: 'تخطي إلى المحتوى',
    loading: 'جارٍ التحميل…', retry: 'حاول مرة أخرى', loadFailed: 'تعذّر تحميل الصفحة', notFound: 'الصفحة غير موجودة', backHome: 'العودة للرئيسية',
    currency: 'ج.م',
    heroTitle: 'البس هويتك', heroText: 'هوديز Uzdix متصممة ببساطة وخامة تقيلة مريحة. اختار لونك، والباقي علينا.', shopNow: 'تسوّق الآن', seeOffers: 'شوف العروض', pickColor: 'اختار لونك', viewThis: 'شوف الموديل ده',
    featured: 'مختارات Uzdix', bestSellers: 'الأكثر مبيعًا', specialOffers: 'عروض وخصومات', viewAll: 'عرض الكل',
    benefitsTitle: 'ليه تشتري من Uzdix؟',
    b1: 'الدفع عند الاستلام', b1t: 'مش هتدفع أي حاجة غير لما الطلب يوصلك.',
    b2: 'تتبّع طلبك', b2t: 'برقم الطلب تعرف هو فين في كل خطوة.',
    b3: 'خامة مريحة', b3t: 'قطن تقيل وبطانة ناعمة تستحمل الغسيل.',
    b4: 'دعم حقيقي', b4t: 'فريق خدمة العملاء بيرد عليك من الموقع نفسه.',
    identityTitle: 'هويتك مش محتاجة صوت عالي', identityText: 'Uzdix براند هوديز بيآمن إن البساطة أوضح طريقة تعبّر بيها عن نفسك. قصّات مريحة، ألوان محسوبة، وتفاصيل هادية تخليك واثق وأنت لابسها.',
    searchProducts: 'ابحث عن هودي…', allSizes: 'كل المقاسات', size: 'المقاس', color: 'اللون', sort: 'الترتيب', inStockOnly: 'المتاح فقط',
    sortNew: 'الأحدث', sortBest: 'الأكثر مبيعًا', sortLow: 'السعر: من الأقل', sortHigh: 'السعر: من الأعلى', sortOff: 'أكبر خصم',
    noResults: 'مفيش منتجات مطابقة', noResultsText: 'جرّب تغيّر البحث أو الفلاتر.', clearFilters: 'مسح الفلاتر', count: 'منتج',
    addToCart: 'أضف للسلة', details: 'التفاصيل', soldOut: 'نفد المخزون', inStock: 'متوفر', lowStock: 'باقي {n} فقط', chooseSize: 'اختار المقاس الأول', colorOut: 'اللون ده خلصان، جرّب لون تاني',
    added: 'اتضاف للسلة', viewCart: 'افتح السلة', maxReached: 'وصلت لأقصى كمية متاحة', quantity: 'الكمية', off: 'خصم {n}%', backProducts: 'كل المنتجات', related: 'ممكن يعجبك كمان',
    noOffers: 'مفيش عروض حاليًا', noOffersText: 'تابعنا، العروض الجديدة بتنزل هنا.', offersIntro: 'خصومات سارية دلوقتي على موديلات مختارة.',
    cartEmpty: 'سلتك فاضية', cartEmptyText: 'ضيف هودي يعجبك وهيظهر هنا.', remove: 'حذف', subtotal: 'المجموع الفرعي', delivery: 'التوصيل', free: 'مجاني', total: 'الإجمالي',
    continueShopping: 'كمّل تسوق', checkout: 'إتمام الطلب', unavailable: 'لم يعد متاحًا بهذه الكمية، عدّل أو احذف المنتج', freeLeft: 'ضيف بـ {n} كمان والتوصيل يبقى مجاني', freeDone: 'مبروك، التوصيل مجاني',
    increase: 'زيادة الكمية', decrease: 'تقليل الكمية',
    yourDetails: 'بيانات التوصيل', fullName: 'الاسم الكامل', phone: 'رقم الهاتف', address: 'العنوان بالتفصيل', notes: 'ملاحظات إضافية (اختياري)',
    payment: 'طريقة الدفع', cod: 'الدفع عند الاستلام', codText: 'الطريقة الوحيدة المتاحة. تدفع نقدًا لما يوصلك الطلب.', placeOrder: 'تأكيد الطلب', orderSummary: 'ملخص الطلب',
    errName: 'اكتب اسمك الكامل (3 أحرف على الأقل)', errPhone: 'رقم الهاتف غير صحيح، مثال: 01012345678', errAddress: 'اكتب العنوان بالتفصيل (10 أحرف على الأقل)',
    orderPlaced: 'تم استلام طلبك', orderPlacedText: 'هنتواصل معاك لتأكيد الطلب. احتفظ برقم الطلب عشان تتابعه.', receipt: 'إيصال الطلب', orderId: 'رقم الطلب', copy: 'نسخ', copied: 'تم النسخ', date: 'التاريخ والوقت',
    customer: 'بيانات العميل', print: 'طباعة الإيصال', trackThis: 'تتبّع الطلب', unitPrice: 'سعر القطعة', product: 'المنتج',
    maskedNote: 'بيانات العميل مخفية لحماية الخصوصية. تظهر كاملة فقط على الجهاز اللي اتعمل منه الطلب.',
    trackIntro: 'اكتب رقم الطلب الموجود في الإيصال.', trackPlaceholder: 'مثال: UZ-7K3P9QXA', trackButton: 'تتبّع', recentOrders: 'طلباتك على الجهاز ده', enterId: 'اكتب رقم الطلب',
    s_received: 'تم استلام الطلب', s_preparing: 'قيد التجهيز', s_ready: 'جاهز للاستلام', s_out_for_delivery: 'في الطريق إليك', s_delivered: 'تم التسليم',
    st_done: 'تمت', st_current: 'الحالة الحالية', st_next: 'لاحقًا', updates: 'تحديثات الطلب', lastUpdate: 'آخر تحديث',
    chatTitle: 'Uzdix Support', online: 'متصل الآن', offline: 'غير متصل، سيب رسالتك وهنرد عليك', connecting: 'جارٍ الاتصال…', noNetwork: 'لا يوجد اتصال',
    chatWelcome: 'أهلًا بيك في Uzdix', chatWelcomeText: 'اكتب اسمك وسؤالك وفريقنا هيرد عليك هنا.', yourName: 'اسمك', yourMessage: 'رسالتك', startChat: 'ابدأ المحادثة', typeMessage: 'اكتب رسالتك…', send: 'إرسال', you: 'أنت', publicSupport: 'خدمة العملاء', founder: 'المؤسس', closedNote: 'المحادثة اتقفلت. ابعت رسالة لو محتاج تفتحها تاني.', newMessages: 'رسائل جديدة',
    errChatName: 'اكتب اسمك (حرفين على الأقل)', errMessage: 'اكتب رسالتك',
    usefulLinks: 'روابط مفيدة', contact: 'تواصل معنا', follow: 'تابعنا', rights: 'كل الحقوق محفوظة', adminLogin: 'دخول الإدارة',
    adClose: 'إغلاق الإعلان', adMore: 'اعرف أكتر',
    favorites: 'المفضلة', favorite: 'أضف للمفضلة', favoriteAdded: 'اتحفظ في المفضلة', favoriteRemoved: 'اتشال من المفضلة', favoritesNote: 'المفضلة محفوظة على الجهاز ده بس.', noFavorites: 'لسه مفيش حاجة في المفضلة', noFavoritesText: 'دوس على القلب في أي منتج وهتلاقيه هنا.',
    governorate: 'المحافظة', chooseGovernorate: 'اختار المحافظة', errGovernorate: 'اختار المحافظة', byArea: 'حسب المحافظة', totalBeforeDelivery: 'الإجمالي قبل التوصيل',
    discount: 'الخصم', couponCode: 'كود الخصم', apply: 'تطبيق', couponOn: 'مفعّل:', couponApplied: 'اتطبق الخصم',
    s_cancelled: 'ملغي', s_returned: 'مرتجع', closed_cancelled: 'الطلب ده اتلغى', closed_returned: 'الطلب ده مرتجع', reason: 'السبب',
    reviews: 'آراء العملاء', noReviews: 'لسه مفيش تقييمات للمنتج ده.', reviewsNote: 'التقييم متاح بس لمن استلم طلبه، وبيظهر بعد المراجعة.', ratingOf: '{n} من 5', storeReply: 'رد Uzdix',
    rateTitle: 'قيّم اللي استلمته', writeReview: 'قيّم المنتج', yourRating: 'تقييمك', yourReview: 'رأيك (اختياري)', phoneOnOrder: 'رقم الهاتف المسجل في الطلب', reviewModeration: 'اسمك بيظهر مختصر، والتقييم بينزل بعد ما نراجعه.', sendReview: 'إرسال التقييم', reviewSent: 'وصلنا تقييمك، شكرًا', reviewThanks: 'شكرًا على تقييمك.', errRating: 'اختار عدد النجوم', cancel: 'إلغاء', close: 'إغلاق',
    sizeGuide: 'دليل المقاسات', chest: 'عرض الصدر', length: 'الطول', sleeve: 'طول الكم',
    notifyLink: 'مقاسك خلصان؟ بلّغني لما يتوفر', notifyTitle: 'بلّغني لما يتوفر', notifyMe: 'سجّل طلبي', notifyNote: 'هنستخدم رقمك بس عشان نبلغك بتوفر المقاس ده.', notifySaved: 'سجّلنا طلبك، هنبلغك أول ما يتوفر',
    share: 'مشاركة', linkCopied: 'اتنسخ رابط المنتج',
    info: 'معلومات', pageAbout: 'مين إحنا', pageShipping: 'الشحن والتوصيل', pageReturns: 'الاستبدال والاسترجاع', pagePrivacy: 'الخصوصية', pageMaterials: 'الخامة والعناية', askUs: 'عندك سؤال؟ كلمنا', whatsapp: 'واتساب',
  },
  en: {
    home: 'Home', products: 'Products', offers: 'Offers', track: 'Track Order', support: 'Customer Service', cart: 'Cart',
    comma: ',', menu: 'Open menu', closeMenu: 'Close menu', theme: 'Switch theme', language: 'العربية', skip: 'Skip to content',
    loading: 'Loading…', retry: 'Try again', loadFailed: 'This page could not load', notFound: 'Page not found', backHome: 'Back to home',
    currency: 'EGP',
    heroTitle: 'Wear your identity', heroText: 'Uzdix hoodies pair a clean design with heavy, comfortable fabric. Pick your colour and we handle the rest.', shopNow: 'Shop now', seeOffers: 'See offers', pickColor: 'Pick your colour', viewThis: 'View this hoodie',
    featured: 'Featured hoodies', bestSellers: 'Best sellers', specialOffers: 'Offers and discounts', viewAll: 'View all',
    benefitsTitle: 'Why shop with Uzdix',
    b1: 'Cash on delivery', b1t: 'You pay nothing until your order reaches you.',
    b2: 'Order tracking', b2t: 'Your order ID shows where it is at every step.',
    b3: 'Comfortable fabric', b3t: 'Heavy cotton with a soft lining that survives washing.',
    b4: 'Real support', b4t: 'Our team replies to you right here on the site.',
    identityTitle: 'Identity does not need to shout', identityText: 'Uzdix believes simplicity is the clearest way to say who you are. Relaxed cuts, considered colours and quiet details that let you wear them with confidence.',
    searchProducts: 'Search hoodies…', allSizes: 'All sizes', size: 'Size', color: 'Colour', sort: 'Sort', inStockOnly: 'In stock only',
    sortNew: 'Newest', sortBest: 'Best selling', sortLow: 'Price: low to high', sortHigh: 'Price: high to low', sortOff: 'Biggest discount',
    noResults: 'No matching products', noResultsText: 'Try a different search or filter.', clearFilters: 'Clear filters', count: 'products',
    addToCart: 'Add to cart', details: 'View details', soldOut: 'Sold out', inStock: 'In stock', lowStock: 'Only {n} left', chooseSize: 'Choose a size first', colorOut: 'This colour is sold out, try another',
    added: 'Added to cart', viewCart: 'View cart', maxReached: 'You reached the available quantity', quantity: 'Quantity', off: '{n}% off', backProducts: 'All products', related: 'You may also like',
    noOffers: 'No offers right now', noOffersText: 'New offers show up here.', offersIntro: 'Discounts running now on selected hoodies.',
    cartEmpty: 'Your cart is empty', cartEmptyText: 'Add a hoodie you like and it will show up here.', remove: 'Remove', subtotal: 'Subtotal', delivery: 'Delivery', free: 'Free', total: 'Total',
    continueShopping: 'Continue shopping', checkout: 'Checkout', unavailable: 'Not available in this quantity. Change or remove it.', freeLeft: 'Add {n} more for free delivery', freeDone: 'You have free delivery',
    increase: 'Increase quantity', decrease: 'Decrease quantity',
    yourDetails: 'Delivery details', fullName: 'Full name', phone: 'Phone number', address: 'Address', notes: 'Additional notes (optional)',
    payment: 'Payment method', cod: 'Cash on delivery', codText: 'The only method available. Pay in cash when your order arrives.', placeOrder: 'Place order', orderSummary: 'Order summary',
    errName: 'Enter your full name (at least 3 characters)', errPhone: 'Enter a valid phone number, e.g. 01012345678', errAddress: 'Enter your full address (at least 10 characters)',
    orderPlaced: 'Order received', orderPlacedText: 'Keep your order ID to track it.', receipt: 'Receipt', orderId: 'Order ID', copy: 'Copy', copied: 'Copied', date: 'Date and time',
    customer: 'Customer', print: 'Print receipt', trackThis: 'Track order', unitPrice: 'Unit price', product: 'Product',
    maskedNote: 'Customer details are hidden for privacy. They show in full only on the device that placed the order.',
    trackIntro: 'Enter the order ID printed on your receipt.', trackPlaceholder: 'e.g. UZ-7K3P9QXA', trackButton: 'Track', recentOrders: 'Your orders on this device', enterId: 'Enter an order ID',
    s_received: 'Order received', s_preparing: 'Preparing', s_ready: 'Ready for pickup', s_out_for_delivery: 'Out for delivery', s_delivered: 'Delivered',
    st_done: 'Done', st_current: 'Current status', st_next: 'Upcoming', updates: 'Status updates', lastUpdate: 'Last updated',
    chatTitle: 'Uzdix Support', online: 'Online', offline: 'Offline — leave a message and we will reply', connecting: 'Connecting…', noNetwork: 'No connection',
    chatWelcome: 'Welcome to Uzdix', chatWelcomeText: 'Tell us your name and question. Our team replies here.', yourName: 'Your name', yourMessage: 'Your message', startChat: 'Start chat', typeMessage: 'Write a message…', send: 'Send', you: 'You', publicSupport: 'Uzdix Support', founder: 'المؤسس', closedNote: 'This chat was closed. Send a message to reopen it.', newMessages: 'new messages',
    errChatName: 'Enter your name (at least 2 characters)', errMessage: 'Write a message',
    usefulLinks: 'Useful links', contact: 'Contact', follow: 'Follow us', rights: 'All rights reserved', adminLogin: 'Admin Login',
    adClose: 'Close advertisement', adMore: 'Learn more',
    favorites: 'Favorites', favorite: 'Add to favorites', favoriteAdded: 'Saved to favorites', favoriteRemoved: 'Removed from favorites', favoritesNote: 'Favorites are saved on this device only.', noFavorites: 'No favorites yet', noFavoritesText: 'Tap the heart on any product to keep it here.',
    governorate: 'Governorate', chooseGovernorate: 'Choose a governorate', errGovernorate: 'Choose your governorate', byArea: 'Depends on governorate', totalBeforeDelivery: 'Total before delivery',
    discount: 'Discount', couponCode: 'Discount code', apply: 'Apply', couponOn: 'Applied:', couponApplied: 'Discount applied',
    s_cancelled: 'Cancelled', s_returned: 'Returned', closed_cancelled: 'This order was cancelled', closed_returned: 'This order was returned', reason: 'Reason',
    reviews: 'Customer reviews', noReviews: 'This product has no reviews yet.', reviewsNote: 'Only customers who received their order can review. Reviews appear after approval.', ratingOf: '{n} out of 5', storeReply: 'Uzdix replied',
    rateTitle: 'Rate what you received', writeReview: 'Rate product', yourRating: 'Your rating', yourReview: 'Your review (optional)', phoneOnOrder: 'Phone number on the order', reviewModeration: 'Your name is shortened, and the review appears after we check it.', sendReview: 'Send review', reviewSent: 'We received your review, thank you', reviewThanks: 'Thanks for your review.', errRating: 'Choose a star rating', cancel: 'Cancel', close: 'Close',
    sizeGuide: 'Size guide', chest: 'Chest width', length: 'Length', sleeve: 'Sleeve',
    notifyLink: 'Size sold out? Tell me when it is back', notifyTitle: 'Back-in-stock alert', notifyMe: 'Save my request', notifyNote: 'We only use your number to tell you about this size.', notifySaved: 'Saved. We will contact you when it is back',
    share: 'Share', linkCopied: 'Product link copied',
    info: 'Information', pageAbout: 'About us', pageShipping: 'Shipping', pageReturns: 'Returns & exchange', pagePrivacy: 'Privacy', pageMaterials: 'Fabric & care', askUs: 'Questions? Contact us', whatsapp: 'WhatsApp',
  },
};

export const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'ar');
export const t = (key, values = {}) =>
  (dictionary[lang()][key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
/** Picks the right language from a { ar, en } pair coming from the server. */
export const pick = (pair) => pair?.[lang()] || pair?.ar || '';

export function setLanguage(next) {
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
  try { localStorage.setItem('uzdix.lang', next); } catch { storage.remove('uzdix.lang'); }
}

export function translatePage() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nLabel)));
}

const locale = () => (lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
export const money = (value) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)} ${t('currency')}`;
export const dateTime = (iso) => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
export const timeOnly = (iso) => new Intl.DateTimeFormat(locale(), { timeStyle: 'short' }).format(new Date(iso));
export const dayOnly = (iso) => new Intl.DateTimeFormat(locale(), { dateStyle: 'full' }).format(new Date(iso));
