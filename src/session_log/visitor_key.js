// The visitor key of a session_log row: user:<id> when signed in, else anon:<keyed hash of IP and user agent>, so a visitor's rows can be grouped without storing more than the log already does.
const ANON_HASH_HEX_LENGTH_INTEGER = 16;
const textEncoder = new TextEncoder();

/**
 * Gets the key that groups one visitor's requests.
 *
 * @param {object} workerEnvironment Worker env with VISITOR_HASH_SECRET
 * @param {Request} request the HTTP request, with its cf-connecting-ip and user-agent headers
 * @param {number|null} userIdInteger the signed-in user's id, or null when anonymous
 * @returns {Promise<string|null>} "user:<id>", or "anon:" and 16 hex characters of HMAC-SHA256(secret, "ip|user agent"); null without the secret or the IP
 */
export async function getVisitorKeyString(workerEnvironment, request, userIdInteger) {
  if (userIdInteger) return `user:${userIdInteger}`;
  const ipString = request.headers.get("cf-connecting-ip");
  if (!workerEnvironment.VISITOR_HASH_SECRET || !ipString) return null;
  const hmacCryptoKey = await crypto.subtle.importKey("raw", textEncoder.encode(workerEnvironment.VISITOR_HASH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signatureUint8Array = new Uint8Array(await crypto.subtle.sign("HMAC", hmacCryptoKey, textEncoder.encode(`${ipString}|${request.headers.get("user-agent") || ""}`)));
  return `anon:${Array.from(signatureUint8Array, (signatureByteInteger) => signatureByteInteger.toString(16).padStart(2, "0")).join("").slice(0, ANON_HASH_HEX_LENGTH_INTEGER)}`;
}
