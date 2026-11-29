/** Time-based one-time codes (RFC 6238), compatible with Google Authenticator and similar apps. */
import crypto from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_SECONDS = 30;

export function base32Encode(buffer) {
  let bits = '';
  for (const byte of buffer) bits += byte.toString(2).padStart(8, '0');
  return bits.match(/.{1,5}/g).map((chunk) => ALPHABET[parseInt(chunk.padEnd(5, '0'), 2)]).join('');
}

export function base32Decode(text) {
  const bits = [...text].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

export const newSecret = () => base32Encode(crypto.randomBytes(20));
export const stepAt = (time = Date.now()) => Math.floor(time / 1000 / STEP_SECONDS);

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Returns the matching time step (allowing 30s of clock drift) or 0. Steps up to `after` are refused. */
export function verifyCode(secret, code, after = 0, time = Date.now()) {
  const now = stepAt(time);
  return [now - 1, now, now + 1].find((step) => step > after && codeAt(secret, step) === code) ?? 0;
}

export const otpauthUri = (secret, account) =>
  `otpauth://totp/Uzdix:${encodeURIComponent(account)}?secret=${secret}&issuer=Uzdix`;
