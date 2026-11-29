/** Egypt's 27 governorates. The code is what gets stored on an order. */
export const GOVERNORATES = [
  ['cairo', 'القاهرة', 'Cairo'], ['giza', 'الجيزة', 'Giza'], ['qalyubia', 'القليوبية', 'Qalyubia'],
  ['alexandria', 'الإسكندرية', 'Alexandria'], ['beheira', 'البحيرة', 'Beheira'], ['matrouh', 'مطروح', 'Matrouh'],
  ['damietta', 'دمياط', 'Damietta'], ['dakahlia', 'الدقهلية', 'Dakahlia'], ['kafr_el_sheikh', 'كفر الشيخ', 'Kafr El Sheikh'],
  ['gharbia', 'الغربية', 'Gharbia'], ['monufia', 'المنوفية', 'Monufia'], ['sharqia', 'الشرقية', 'Sharqia'],
  ['port_said', 'بورسعيد', 'Port Said'], ['ismailia', 'الإسماعيلية', 'Ismailia'], ['suez', 'السويس', 'Suez'],
  ['north_sinai', 'شمال سيناء', 'North Sinai'], ['south_sinai', 'جنوب سيناء', 'South Sinai'], ['beni_suef', 'بني سويف', 'Beni Suef'],
  ['fayoum', 'الفيوم', 'Fayoum'], ['minya', 'المنيا', 'Minya'], ['assiut', 'أسيوط', 'Assiut'],
  ['sohag', 'سوهاج', 'Sohag'], ['qena', 'قنا', 'Qena'], ['luxor', 'الأقصر', 'Luxor'],
  ['aswan', 'أسوان', 'Aswan'], ['red_sea', 'البحر الأحمر', 'Red Sea'], ['new_valley', 'الوادي الجديد', 'New Valley'],
].map(([code, ar, en]) => ({ code, ar, en }));

export const governorate = (code) => GOVERNORATES.find((g) => g.code === code) ?? null;

/** Every governorate with its effective delivery fee (pounds) and whether delivery is offered there. */
export const shippingTable = (settings) => GOVERNORATES.map((g) => {
  const own = settings.shipping?.[g.code];
  return { ...g, fee: own?.fee ?? settings.deliveryFee, custom: own?.fee ?? null, enabled: own?.enabled !== false };
});
