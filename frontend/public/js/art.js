/** Original vector hoodie drawing, used by the hero and to generate the demo product images. */
export function hoodieSVG({ color = '#26272c', style = 'classic', accent = '#f4f4f2', label = 'Hoodie' } = {}) {
  const oversized = style === 'oversized';
  const sleeve = style === 'block' ? accent : color;
  const body = 'M128 128Q150 112 172 104H228Q250 112 272 128L284 192L280 360Q200 373 120 360L116 192Z';
  const left = 'M130 128Q98 136 86 170L50 332L98 345L122 232L128 168Z';
  const right = 'M270 128Q302 136 314 170L350 332L302 345L278 232L272 168Z';
  const edge = 'stroke="#000" stroke-opacity=".16" stroke-width="1.5" stroke-linejoin="round"';
  const seam = 'fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.6" stroke-dasharray="4 3"';
  const part = (d, fill) => `<path d="${d}" fill="${fill}" ${edge}/>`;
  const shade = (d, opacity = 0.14) => `<path d="${d}" fill="#000" fill-opacity="${opacity}"/>`;
  const ribs = (x1, y1, x2, y2, n, dx, dy) => Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / (n + 1);
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    return `M${x.toFixed(1)} ${y.toFixed(1)}l${dx} ${dy}`;
  }).join('');
  const rib = (d) => `<path d="${d}" stroke="#000" stroke-opacity=".2" stroke-width="1.4" fill="none"/>`;

  const details = {
    zip: `<path d="M200 144V386" stroke="#000" stroke-opacity=".35" stroke-width="5"/><path d="M200 144V386" stroke="#d9dade" stroke-width="2" stroke-dasharray="2 2"/><rect x="196" y="162" width="8" height="18" rx="3" fill="#c7c9cf"/>`,
    graphic: `<g fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"><circle cx="200" cy="222" r="31"/><path d="M188 207v17a12 12 0 0 0 24 0v-17"/></g>`,
    stripe: `<path d="M117 218Q200 229 283 218V240Q200 251 117 240Z" fill="${accent}"/><path d="M117 247Q200 258 283 247V254Q200 265 117 254Z" fill="${accent}"/>`,
    block: `<path d="M117 205Q200 218 283 205L284 192L272 128Q250 112 228 104H172Q150 112 128 128L116 192Z" fill="${accent}" fill-opacity=".92"/>`,
  }[style] ?? '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${oversized ? '18 4 364 420' : '24 8 352 408'}" role="img" aria-label="${label}">
<ellipse cx="200" cy="402" rx="118" ry="7" fill="#000" fill-opacity=".1"/>
<g${oversized ? ' transform="translate(-14 -2) scale(1.07 1.005)"' : ''}>
${part(left, sleeve)}${part(right, sleeve)}
${shade('M122 232L128 168L132 215L104 340L98 345Z')}${shade('M278 232L272 168L268 215L296 340L302 345Z')}
${part('M50 332L98 345L92 372L45 359Z', sleeve)}${part('M350 332L302 345L308 372L355 359Z', sleeve)}
${rib(ribs(50, 332, 98, 345, 7, -5.5, 26))}${rib(ribs(302, 345, 350, 332, 7, 5.5, 26))}
${part(body, color)}
${details}
${shade('M116 192L128 168L136 361L120 360Z', 0.1)}${shade('M284 192L272 168L264 361L280 360Z', 0.1)}
${part('M120 359Q200 372 280 359L277 387Q200 400 123 387Z', color)}
${rib(ribs(120, 361, 280, 361, 24, 0, 27))}
${style === 'zip'
    ? `<path d="M158 270H190V342H132ZM242 270H210V342H268Z" fill="${color}" ${edge}/>`
    : `<path d="M156 272H244L268 342H132Z" fill="${color}" ${edge}/>${shade('M156 272L132 342H144L163 276Z')}${shade('M244 272L268 342H256L237 276Z')}<path d="M159 278H241M137 336H263" ${seam}/>`}
${part('M150 114C137 57 166 28 200 28S263 57 250 114Q229 140 200 150Q171 140 150 114Z', color)}
<path d="M167 108C163 71 178 54 200 54S237 71 233 108Q219 127 200 136Q181 127 167 108Z" fill="${color}"/>
<path d="M167 108C163 71 178 54 200 54S237 71 233 108Q219 127 200 136Q181 127 167 108Z" fill="#000" fill-opacity=".34"/>
<path d="M200 28V54" ${seam}/>
<path d="M187 130Q180 168 184 208M213 130Q222 164 217 198" fill="none" stroke="${accent}" stroke-width="3.2" stroke-linecap="round"/>
<path d="M184 207v14M217 197v14" stroke="#b9bbc2" stroke-width="5.5" stroke-linecap="round"/>
<g transform="translate(230 196)"><rect width="34" height="14" rx="2" fill="${accent}"/><text x="17" y="10" text-anchor="middle" font-family="Arial, sans-serif" font-size="7.5" font-weight="700" fill="${accent === '#16161a' ? '#fff' : '#16161a'}">UZDIX</text></g>
</g></svg>`;
}
