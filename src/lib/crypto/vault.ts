import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { serverEnv } from "@/lib/env";

/**
 * Symmetric encryption for provider refresh tokens at rest.
 *
 * AES-256-GCM with a random 12-byte IV per encryption. The stored envelope is
 * `v1:<iv>:<authTag>:<ciphertext>` (all base64). The key comes from
 * TOKEN_ENCRYPTION_KEY (base64 of 32 bytes) and NEVER leaves the server; the
 * decrypted token is only ever handed to the sync engine, never the client.
 */

const VERSION = "v1";
const ALGO = "aes-256-gcm";
const IV_BYTES = 12;

let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = Buffer.from(serverEnv().TOKEN_ENCRYPTION_KEY, "base64");
  if (raw.length !== 32) {
    throw new Error(
      `TOKEN_ENCRYPTION_KEY must decode to 32 bytes (got ${raw.length}). ` +
        `Generate one with: openssl rand -base64 32`,
    );
  }
  cachedKey = raw;
  return raw;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGO, key(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64"),
    authTag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decryptSecret(envelope: string): string {
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("Malformed encrypted secret envelope");
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv(
    ALGO,
    key(),
    Buffer.from(ivB64!, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64!, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(dataB64!, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
