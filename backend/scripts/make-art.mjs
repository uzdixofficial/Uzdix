// Regenerates the demo product images:  node scripts/make-art.mjs
import fs from 'node:fs';
import { hoodieSVG } from '../../frontend/public/js/art.js';
import { DEMO_PRODUCTS } from '../server/demo-data.js';

const dir = new URL('../../frontend/public/assets/images/products/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });
for (const product of DEMO_PRODUCTS) {
  for (const color of product.colors) {
    const svg = hoodieSVG({ color: color.hex, style: product.style, accent: color.accent, label: `${product.en} ${color.en}` });
    fs.writeFileSync(new URL(`${product.slug}-${color.en.toLowerCase()}.svg`, dir), svg);
  }
}
console.log('done');
