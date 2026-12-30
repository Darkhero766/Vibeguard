import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_ENV = "GITHUB_TOKEN_ENCRYPTION_KEY";

function getKey(): Buffer {
  const raw = process.env[KEY_ENV];
  if (!raw) {
    throw new Error(
      `${KEY_ENV} is not set. Generate a 64-character hex string and add it as a Replit Secret.`,
    );
  }
  // Decode only after validating the entire string. A hex decoder alone
  // can silently accept a valid prefix followed by malformed data.
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(`${KEY_ENV} must be exactly 64 hex characters (32 bytes).`);
  }
  return Buffer.from(raw, "hex");
}

/**
 * Encrypt a plaintext string with AES-256-GCM.
 * Returns a "iv:authTag:ciphertext" string (all hex-encoded).
 */
export function encryptToken(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(12); // 96-bit IV is standard for GCM
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [iv.toString("hex"), tag.toString("hex"), encrypted.toString("hex")].join(":");
}

/**
 * Decrypt a string produced by encryptToken.
 */
export function decryptToken(stored: string): string {
  const key = getKey();
  const parts = stored.split(":");
  if (parts.length !== 3) throw new Error("Invalid encrypted token format");
  const [ivHex, tagHex, ctHex] = parts;
  // Preserve the writer's 12-byte IV, 16-byte tag and whole-byte payload.
  if (!/^[0-9a-fA-F]{24}$/.test(ivHex) ||
      !/^[0-9a-fA-F]{32}$/.test(tagHex) ||
      ctHex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(ctHex)) {
    throw new Error("Invalid encrypted token format");
  }
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const ct = Buffer.from(ctHex, "hex");
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}
