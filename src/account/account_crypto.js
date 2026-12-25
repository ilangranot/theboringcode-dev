// Passwords (PBKDF2-SHA-256, salted), session tokens (random, stored hashed) and customers' Anthropic keys (AES-256-GCM at rest).
// Web Crypto only; PBKDF2 iterations are the most Cloudflare Workers allow.

const PBKDF2_ITERATION_INTEGER = 100000;
const textEncoder = new TextEncoder();

/**
 * Hashes a password with a fresh random salt.
 *
 * @param {string} passwordString the password
 * @returns {Promise<{hashString: string, saltString: string}>} base64 hash and salt
 */
export async function getPasswordHashDict(passwordString) {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  return { hashString: getBase64String(await getPbkdf2Bytes(passwordString, saltBytes)), saltString: getBase64String(saltBytes) };
}

/**
 * Checks a password against a stored hash in constant time.
 *
 * @param {string} passwordString the password to check
 * @param {string} hashString the stored base64 hash
 * @param {string} saltString the stored base64 salt
 * @returns {Promise<boolean>} true when the password matches
 */
export async function isPasswordMatching(passwordString, hashString, saltString) {
  const candidateBytes = await getPbkdf2Bytes(passwordString, getBytesFromBase64(saltString));
  return crypto.subtle.timingSafeEqual(candidateBytes, getBytesFromBase64(hashString));
}

/**
 * Creates a random session token.
 *
 * @returns {string} a base64url token for the cookie; store only its hash
 */
export function getNewSessionTokenString() {
  return getBase64String(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Hashes a session token for storage and lookup.
 *
 * @param {string} tokenString the session token
 * @returns {Promise<string>} its base64 SHA-256 hash
 */
export async function getTokenHashString(tokenString) {
  return getBase64String(new Uint8Array(await crypto.subtle.digest("SHA-256", textEncoder.encode(tokenString))));
}

/**
 * Encrypts a customer's Anthropic key, bound to their user id.
 *
 * @param {string} apiKeyString the key
 * @param {number} userIdInteger the owner, as additional authenticated data
 * @param {string} secretString base64 256-bit KEY_ENCRYPTION_SECRET
 * @returns {Promise<string>} base64 of iv + ciphertext
 */
export async function getEncryptedKeyString(apiKeyString, userIdInteger, secretString) {
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv: ivBytes, additionalData: textEncoder.encode(String(userIdInteger)) },
    await getAesKey(secretString), textEncoder.encode(apiKeyString));
  return getBase64String(new Uint8Array([...ivBytes, ...new Uint8Array(cipherBuffer)]));
}

/**
 * Decrypts a customer's Anthropic key.
 *
 * @param {string} encryptedKeyString base64 of iv + ciphertext
 * @param {number} userIdInteger the owner it was bound to
 * @param {string} secretString base64 256-bit KEY_ENCRYPTION_SECRET
 * @returns {Promise<string>} the key
 * @throws {Error} if the ciphertext was tampered with or bound to another user
 */
export async function getDecryptedKeyString(encryptedKeyString, userIdInteger, secretString) {
  const encryptedBytes = getBytesFromBase64(encryptedKeyString);
  const plainBuffer = await crypto.subtle.decrypt({ name: "AES-GCM", iv: encryptedBytes.slice(0, 12), additionalData: textEncoder.encode(String(userIdInteger)) },
    await getAesKey(secretString), encryptedBytes.slice(12));
  return new TextDecoder().decode(plainBuffer);
}

async function getPbkdf2Bytes(passwordString, saltBytes) {
  const passwordKey = await crypto.subtle.importKey("raw", textEncoder.encode(passwordString), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: PBKDF2_ITERATION_INTEGER }, passwordKey, 256));
}

function getAesKey(secretString) {
  return crypto.subtle.importKey("raw", getBytesFromBase64(secretString), "AES-GCM", false, ["encrypt", "decrypt"]);
}

function getBase64String(sourceUint8Array) {
  return btoa(String.fromCharCode(...sourceUint8Array));
}

function getBytesFromBase64(base64String) {
  return Uint8Array.from(atob(base64String), (binaryCharacterString) => binaryCharacterString.charCodeAt(0));
}
