/** Shareable product links with previews, plus the files search engines look for. */
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_PRODUCTS } from './cart.js';
import { isHttps } from './http.js';
import { escapeHtml } from '../../../frontend/public/js/ui.js';

export function siteUrl(config, req) {
  const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host ?? '') ? req.headers.host : 'localhost';
  const base = config.siteUrl || `http://${host}`;
  // A visitor on HTTPS always gets HTTPS links, even if SITE_URL was left out or typed with http.
  return isHttps(config, req) ? base.replace(/^http:/, 'https:') : base;
}

const send = (req, res, type, body, status = 200) => {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'Content-Length': Buffer.byteLength(body) });
  res.end(req.method === 'HEAD' ? undefined : body);
};

/** The storefront page with this product's title, description and picture in its head. */
export function productLanding(req, res, { db, config }, id) {
  const page = fs.readFileSync(path.join(config.publicDir, 'index.html'), 'utf8');
  const product = db.get(`SELECT * FROM products WHERE id = ? AND ${PUBLIC_PRODUCTS}`, Number(id));
  if (!product) return send(req, res, 'text/html', page, 404);
  const base = siteUrl(config, req);
  const price = (product.sale_price ?? product.price) / 100;
  const title = `${product.name_ar} — Uzdix`;
  const description = `${product.description_ar.replace(/\s+/g, ' ').slice(0, 180)} السعر ${price} ج.م، الدفع عند الاستلام.`;
  const url = `${base}/p/${product.id}`;
  // Social apps do not draw SVG pictures, so those products share the brand picture instead.
  const [picture] = JSON.parse(product.images);
  const image = picture.endsWith('.svg') ? SHARE_IMAGE : picture;
  const tags = [
    ['og:type', 'product'], ['og:site_name', 'Uzdix'], ['og:title', title], ['og:description', description], ['og:url', url],
    ['og:image', `${base}${image}`], ['product:price:amount', price], ['product:price:currency', 'EGP'],
  ].map(([name, value]) => `<meta property="${name}" content="${escapeHtml(value)}">`).join('\n  ');
  const body = page
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${escapeHtml(description)}">`)
    .replace('</head>', () => `  ${tags}\n  <link rel="canonical" href="${escapeHtml(url)}">\n</head>`);
  return send(req, res, 'text/html', body);
}

const SHARE_IMAGE = '/assets/images/share.png';

/** The home page with a preview picture and title for links shared on WhatsApp, Instagram or Facebook. */
export function homeLanding(req, res, { config }) {
  const page = fs.readFileSync(path.join(config.publicDir, 'index.html'), 'utf8');
  const base = siteUrl(config, req);
  const description = /<meta name="description" content="([^"]*)"/.exec(page)?.[1] ?? '';
  const tags = [
    ['og:type', 'website'], ['og:site_name', 'Uzdix'], ['og:title', 'Uzdix — Wear Your Identity'], ['og:url', `${base}/`],
    ['og:image', `${base}${SHARE_IMAGE}`], ['og:image:width', '1200'], ['og:image:height', '630'], ['og:locale', 'ar_EG'],
  ].map(([name, value]) => `<meta property="${name}" content="${escapeHtml(value)}">`).join('\n  ');
  const body = page.replace('</head>', () => `  ${tags}\n  <meta property="og:description" content="${description}">`
    + `\n  <meta name="twitter:card" content="summary_large_image">\n  <link rel="canonical" href="${escapeHtml(base)}/">\n</head>`);
  return send(req, res, 'text/html', body);
}

export const robots = (req, res, { config }) => send(req, res, 'text/plain',
  `User-agent: *\nAllow: /\nSitemap: ${siteUrl(config, req)}/sitemap.xml\n`);

export function sitemap(req, res, { db, config }) {
  const base = siteUrl(config, req);
  const urls = [`<url><loc>${base}/</loc></url>`,
    ...db.all(`SELECT id, updated_at FROM products WHERE ${PUBLIC_PRODUCTS} ORDER BY id`)
      .map((p) => `<url><loc>${base}/p/${p.id}</loc><lastmod>${p.updated_at.slice(0, 10)}</lastmod></url>`)];
  return send(req, res, 'application/xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
}
