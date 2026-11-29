/** Starting text for the editable pages. The founder reviews and edits it from the dashboard. */
export const DEFAULT_PAGES = {
  // Left empty on purpose: only the founder knows the real fabric. Hidden from shoppers until filled in.
  materials: { ar: '', en: '' },
  about: {
    ar: 'Uzdix براند مصري للهوديز.\n\nبنؤمن إن البساطة أوضح طريقة تعبّر بيها عن نفسك: قصّات مريحة، ألوان محسوبة، وتفاصيل هادية.',
    en: 'Uzdix is an Egyptian hoodie brand.\n\nWe believe simplicity is the clearest way to say who you are: relaxed cuts, considered colours and quiet details.',
  },
  shipping: {
    ar: 'بنوصل لكل المحافظات المتاحة في صفحة إتمام الطلب، ورسوم التوصيل بتظهر حسب محافظتك قبل ما تأكد.\n\nالدفع عند الاستلام فقط.\n\nهنتواصل معاك لتأكيد الطلب قبل تجهيزه.',
    en: 'We deliver to every governorate listed at checkout. The delivery fee for yours is shown before you confirm.\n\nPayment is cash on delivery only.\n\nWe contact you to confirm the order before preparing it.',
  },
  returns: {
    ar: 'تقدر تستبدل أو ترجّع المنتج خلال 14 يوم من استلامه بدون إبداء أسباب، بشرط إنه ما يكونش اتغير أو اتلف بسبب استخدامك.\n\nلو المنتج فيه عيب أو غير مطابق، تقدر تستبدله أو ترجّعه خلال 30 يوم من استلامه بدون أي تكلفة عليك.\n\nفي غير حالة العيب، مصاريف شحن الإرجاع على العميل.\n\nالمبلغ بيرجع خلال 7 أيام من استلامنا للمنتج. للبدء كلّم خدمة العملاء برقم الطلب.',
    en: 'You may exchange or return a product within 14 days of receiving it, without giving a reason, provided it has not been altered or damaged through your use.\n\nA faulty or non-matching product may be exchanged or returned within 30 days at no cost to you.\n\nUnless the product is faulty, you pay the return shipping.\n\nRefunds are made within 7 days of us receiving the product. Contact customer service with your order ID to start.',
  },
  privacy: {
    ar: 'بنجمع بس البيانات اللازمة لتوصيل طلبك: الاسم ورقم الهاتف والمحافظة والعنوان وملاحظاتك.\n\nبنستخدمها لتجهيز الطلب وتوصيله والتواصل معاك بخصوصه، وبنشاركها مع شركة الشحن بالقدر اللازم للتوصيل.\n\nالموقع بيحفظ سلتك وتفضيلاتك في متصفحك.\n\nلو عاوز تعدّل أو تمسح بياناتك كلّم خدمة العملاء.',
    en: 'We collect only what we need to deliver your order: your name, phone number, governorate, address and notes.\n\nWe use it to prepare and deliver the order and to contact you about it, and share it with the courier only as far as delivery requires.\n\nThe site keeps your cart and preferences in your browser.\n\nContact customer service to correct or delete your data.',
  },
};

/** Sample measurements, hidden until the founder replaces them with real ones and switches it on. */
export const DEFAULT_SIZE_GUIDE = {
  enabled: false,
  rows: [
    { size: 'S', chest: '56', length: '66', sleeve: '60' },
    { size: 'M', chest: '59', length: '69', sleeve: '61' },
    { size: 'L', chest: '62', length: '72', sleeve: '62' },
    { size: 'XL', chest: '65', length: '74', sleeve: '63' },
    { size: 'XXL', chest: '68', length: '76', sleeve: '64' },
  ],
  note: { ar: 'المقاسات بالسنتيمتر، مقاسة والقطعة مفرودة.', en: 'Measurements in centimetres, taken with the garment laid flat.' },
};
