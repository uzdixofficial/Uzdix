import fs from 'node:fs';
import path from 'node:path';
import { randomToken } from './security.js';
import { invalid } from './errors.js';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

// The file type comes from the file's own bytes, never from what the browser claims.
// SVG is deliberately rejected because it can carry scripts.
function detectType(buf) {
  if (buf.length < 12) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (['GIF87a', 'GIF89a'].includes(buf.toString('ascii', 0, 6))) return 'gif';
  return null;
}

export function saveImage(uploadDir, dataUrl) {
  const match = typeof dataUrl === 'string' && /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw invalid('الملف ليس صورة صالحة');
  const buffer = Buffer.from(match[1], 'base64');
  if (buffer.length > MAX_IMAGE_BYTES) throw invalid('حجم الصورة أكبر من 4 ميجابايت');
  const ext = detectType(buffer);
  if (!ext) throw invalid('الأنواع المسموحة: PNG و JPG و WEBP و GIF');
  const name = `${randomToken(16)}.${ext}`;
  fs.writeFileSync(path.join(uploadDir, name), buffer, { flag: 'wx' });
  return `/uploads/${name}`;
}
