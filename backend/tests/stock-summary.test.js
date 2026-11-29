import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeStock } from '../../frontend/admin/stock-summary.js';

const color = (id, ar) => ({ id, name: { ar, en: id }, hex: '#111111' });
const row = (colorId, size, quantity) => ({ colorId, size, quantity });

const products = [
  {
    colors: [color('a', 'أسود'), color('b', 'أبيض')],
    variants: [row('a', 'L', 4), row('a', 'M', 0), row('b', 'L', 0), row('b', 'M', 3)],
  },
  // The same colour typed without the hamza, with a size the first product does not offer.
  { colors: [color('c', ' اسود ')], variants: [row('c', 'XL', 2), row('c', 'M', 5)] },
];

test('stock summary counts pieces per colour and lists the sizes of each', () => {
  const { total, colors } = summarizeStock(products);
  assert.equal(total, 14);
  assert.deepEqual(colors.map((c) => [c.name, c.quantity]), [['أسود', 11], ['أبيض', 3]]);
  assert.deepEqual(colors[0].available, [
    { size: 'M', quantity: 5 }, { size: 'L', quantity: 4 }, { size: 'XL', quantity: 2 },
  ]);
  assert.deepEqual(colors[0].out, []);
  assert.deepEqual(colors[1].out, ['L']);
});

test('stock summary counts pieces per size and lists the colours of each', () => {
  const { sizes } = summarizeStock(products);
  assert.deepEqual(sizes.map((s) => [s.size, s.quantity]), [['M', 8], ['L', 4], ['XL', 2]]);
  assert.deepEqual(sizes[0].available.map((c) => [c.name, c.quantity]), [['أسود', 5], ['أبيض', 3]]);
  assert.deepEqual(sizes[1].out.map((c) => c.name), ['أبيض']);
  // A combination no product offers is neither available nor sold out.
  assert.deepEqual([...sizes[2].available, ...sizes[2].out].map((c) => c.name), ['أسود']);
});

test('stock summary of an empty catalogue is empty', () => {
  assert.deepEqual(summarizeStock([]), { total: 0, colors: [], sizes: [] });
});
