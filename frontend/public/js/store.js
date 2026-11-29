import { request } from './api.js';

/** Catalogue data shared by every page. Refetched when older than 20 seconds. */
export const state = { products: [], settings: null, loadedAt: 0 };

export async function loadCatalog({ force = false } = {}) {
  if (!force && state.settings && Date.now() - state.loadedAt < 20_000) return state;
  const [{ products }, settings] = await Promise.all([request('/api/products'), request('/api/settings')]);
  Object.assign(state, { products, settings, loadedAt: Date.now() });
  return state;
}

export const findProduct = (id) => state.products.find((p) => p.id === Number(id));

/** Available units of one colour (English name) and size. The server caps the figure at 10. */
export const variantStock = (product, color, size) =>
  product?.variants.find((v) => v.color === color && v.size === size)?.quantity ?? 0;
export const colorInStock = (product, color) => product.variants.some((v) => v.color === color && v.quantity > 0);
/** The colour shown first: the first one that can actually be bought. */
export const defaultColor = (product) =>
  product.colors.find((c) => colorInStock(product, c.name.en)) ?? product.colors[0];
