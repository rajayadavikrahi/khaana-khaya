import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../env";

/**
 * AES-256-GCM for everything personal we store: voice samples, Mummy's notes,
 * transcripts, phone numbers. Format: "v1." + base64url(iv[12] | tag[16] | ciphertext).
 * The key is DATA_ENCRYPTION_KEY (32 bytes, base64).
 */
const VERSION = "v1.";

function key(): Buffer {
  return Buffer.from(env("encryption").DATA_ENCRYPTION_KEY, "base64");
}

export function sealBytes(plain: Uint8Array): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return VERSION + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function openBytes(sealed: string): Uint8Array {
  if (!sealed.startsWith(VERSION)) throw new Error("Unknown sealed format");
  const raw = Buffer.from(sealed.slice(VERSION.length), "base64url");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return new Uint8Array(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]));
}

export const seal = (text: string): string => sealBytes(Buffer.from(text, "utf8"));
export const open = (sealed: string): string => Buffer.from(openBytes(sealed)).toString("utf8");

export function sealJson(value: unknown): string {
  return seal(JSON.stringify(value));
}
export function openJson(sealed: string): unknown {
  return JSON.parse(open(sealed));
}
