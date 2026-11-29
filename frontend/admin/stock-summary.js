/**
 * Totals per colour and per size, for one product or the whole catalogue.
 * Pure calculation (no browser APIs) so it can be tested on its own.
 */
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
const rank = (size) => (SIZE_ORDER.includes(size) ? SIZE_ORDER.indexOf(size) : SIZE_ORDER.length);

/** Colour ids belong to one product, so colours are matched across products by their Arabic name. */
const colorKey = (name) => name.normalize('NFC').replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا')
  .replace(/\s+/g, ' ').trim().toLowerCase();

export function summarizeStock(products) {
  const colors = new Map();
  const sizes = new Map();
  const pairs = new Map();
  let total = 0;

  for (const product of products) {
    for (const { colorId, size, quantity } of product.variants) {
      const color = product.colors.find((c) => c.id === colorId);
      const key = colorKey(color.name.ar);
      if (!colors.has(key)) colors.set(key, { key, name: color.name.ar.trim(), hex: color.hex, quantity: 0 });
      if (!sizes.has(size)) sizes.set(size, { size, quantity: 0 });
      const pairKey = JSON.stringify([key, size]);
      if (!pairs.has(pairKey)) pairs.set(pairKey, { key, size, quantity: 0 });
      colors.get(key).quantity += quantity;
      sizes.get(size).quantity += quantity;
      pairs.get(pairKey).quantity += quantity;
      total += quantity;
    }
  }

  const bySize = [...pairs.values()].sort((a, b) => rank(a.size) - rank(b.size));
  const colorList = [...colors.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'ar'));
  return {
    total,
    colors: colorList.map((color) => {
      const own = bySize.filter((p) => p.key === color.key);
      return {
        name: color.name,
        hex: color.hex,
        quantity: color.quantity,
        available: own.filter((p) => p.quantity > 0).map(({ size, quantity }) => ({ size, quantity })),
        out: own.filter((p) => p.quantity === 0).map((p) => p.size),
      };
    }),
    sizes: [...sizes.values()].sort((a, b) => rank(a.size) - rank(b.size)).map(({ size, quantity }) => {
      const own = colorList.flatMap((color) => bySize.filter((p) => p.size === size && p.key === color.key)
        .map((p) => ({ name: color.name, hex: color.hex, quantity: p.quantity })));
      return {
        size,
        quantity,
        available: own.filter((c) => c.quantity > 0).sort((a, b) => b.quantity - a.quantity),
        out: own.filter((c) => c.quantity === 0).map(({ name, hex }) => ({ name, hex })),
      };
    }),
  };
}
