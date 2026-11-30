/**
 * BCCU session crypto, ported from the MIT-licensed NavGen3 project (Pavanayi1/KTM-Nav-GEN3, BccuCrypto.kt),
 * whose authors document it as derived from decompiled apps. See docs/BCCU_PORT.md for provenance and caveats.
 *
 * NOT independently verified against a bike by RideLink's author. Pure functions only: no I/O.
 *
 * Handshake keys are NOT a manufacturer secret: both sides contribute random nonces, and the rider approves
 * the new phone on the dashboard itself. Nothing here defeats an authentication check.
 */
import { cbc } from '@noble/ciphers/aes.js';
import { sha512 } from '@noble/hashes/sha2.js';

export const BLOCK = 16;

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

/** AES-128-CBC, no padding. Input length must be a multiple of 16. */
export function aes(input: Uint8Array, key: Uint8Array, iv: Uint8Array, encrypt: boolean): Uint8Array {
  const c = cbc(key, iv, { disablePadding: true });
  return encrypt ? c.encrypt(input) : c.decrypt(input);
}

/** Data-plane framing: 16 random bytes + payload + random fill; last byte = pad length (1..16). */
export function frame(data: Uint8Array, rnd: (n: number) => Uint8Array = randomBytes): Uint8Array {
  const padLen = BLOCK - (data.length % BLOCK);
  const total = data.length + BLOCK + padLen;
  const out = new Uint8Array(total);
  out.set(rnd(BLOCK), 0);
  out.set(data, BLOCK);
  const fillStart = BLOCK + data.length;
  const fillLen = total - 1 - fillStart;
  if (fillLen > 0) out.set(rnd(fillLen), fillStart);
  out[total - 1] = padLen;
  return out;
}

export function unframe(data: Uint8Array): Uint8Array {
  if (data.length === 0) return data;
  const padLen = data[data.length - 1];
  const body = data.slice(BLOCK);
  return body.slice(0, Math.max(0, body.length - padLen));
}

export const encryptData = (payload: Uint8Array, key: Uint8Array, iv: Uint8Array) => aes(frame(payload), key, iv, true);
export const decryptData = (msg: Uint8Array, key: Uint8Array, iv: Uint8Array) => unframe(aes(msg, key, iv, false));

/** Handshake control messages are one raw AES block, no framing. */
export const encryptControl = (p16: Uint8Array, key: Uint8Array, iv: Uint8Array) => aes(p16, key, iv, true);
export const decryptControl = (m: Uint8Array, key: Uint8Array, iv: Uint8Array) => aes(m, key, iv, false);

/** 16 random bytes with [2]=0xFF marker, [4]=command, [6]=0x01 version. */
export function buildControlMessage(command: number, rnd: (n: number) => Uint8Array = randomBytes): Uint8Array {
  const m = rnd(BLOCK).slice();
  m[2] = 0xff; m[4] = command & 0xff; m[6] = 0x01;
  return m;
}

/** Mix the bike's nonce m1 and ours m2 into a temporary IV and secret. */
export function computeTempIvAndSecret(m1: Uint8Array, m2: Uint8Array): { iv: Uint8Array; secret: Uint8Array } {
  const iv = new Uint8Array(BLOCK), secret = new Uint8Array(BLOCK);
  for (let i = 0; i < 8; i++) {
    iv[i] = m1[8 + i]; iv[8 + i] = m2[i];
    secret[i] = m2[8 + i]; secret[8 + i] = m1[i];
  }
  return { iv, secret };
}

/** Bytes [8,16) of the decrypted challenge mirrored into a 16-byte palindrome. */
export function buildMirrored(challenge: Uint8Array): Uint8Array {
  const out = new Uint8Array(BLOCK);
  for (let i = 0; i < 8; i++) { out[i] = challenge[8 + i]; out[15 - i] = challenge[8 + i]; }
  return out;
}

/** 4 rotations of [challenge, mirrored, tempIv, tempSecret] → SHA-512 → 4×16-byte chunks = 16 keys. */
export function deriveSessionKeys(challenge: Uint8Array, mirrored: Uint8Array, tempIv: Uint8Array, tempSecret: Uint8Array): Uint8Array[] {
  const base = [challenge, mirrored, tempIv, tempSecret];
  const keys: Uint8Array[] = [];
  for (let rot = 0; rot < 4; rot++) {
    const buf = new Uint8Array(64);
    for (let slot = 0; slot < 4; slot++) buf.set(base[(slot + rot) % 4], slot * BLOCK);
    const d = sha512(buf);
    for (let c = 0; c < 4; c++) keys.push(d.slice(c * BLOCK, c * BLOCK + BLOCK));
  }
  return keys;
}

export const toHex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));
