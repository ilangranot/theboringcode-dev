// The GitHub App: PKCS#1 keys signing app JWTs, manifest conversion, installation tokens (cached) and the OAuth proof of an installation, with fetch stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { getEncryptedKeyString, getDecryptedKeyString } from "../src/account/account_crypto.js";
import { createAppFromManifestCode, getGithubDictByCode, getInstallationTokenString, getManifestDict, getPkcs8BytesFromPkcs1, getRepositoryNameList, getSignedJwtString } from "../src/account/github_app.js";

const SECRET_STRING = randomBytes(32).toString("base64");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "der" } });
const PKCS8_PEM_STRING = generateKeyPairSync("rsa", { modulusLength: 1024, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "der" } }).privateKey;
const NOW_SECOND_INTEGER = 1800000000;

test("the manifest asks for read-only access, no webhooks, and names the staging app apart", () => {
  const manifestDict = getManifestDict("https://theboringcode.dev", false);
  assert.deepEqual([manifestDict.name, manifestDict.redirect_url, manifestDict.callback_urls, manifestDict.setup_url], ["theboringcode.dev", "https://theboringcode.dev/api/github/app-created", ["https://theboringcode.dev/api/github/callback"], "https://theboringcode.dev/api/github/connect"]);
  assert.deepEqual(manifestDict.default_permissions, { contents: "read", pull_requests: "read", metadata: "read" });
  assert.deepEqual([manifestDict.hook_attributes, manifestDict.default_events, manifestDict.request_oauth_on_install, manifestDict.setup_on_update, manifestDict.public], [{ url: "https://theboringcode.dev/api/github/webhook", active: false }, [], false, true, true]);
  assert.equal(getManifestDict("https://staging.theboringcode.dev", true).name, "theboringcode.dev staging");
});

test("a PKCS#1 key is wrapped as PKCS#8 and the JWT it signs verifies with the public key", async () => {
  const jwtString = await getSignedJwtString(privateKey, "Iv1.client", NOW_SECOND_INTEGER);
  const [headerString, payloadString, signatureString] = jwtString.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(headerString, "base64url")), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(JSON.parse(Buffer.from(payloadString, "base64url")), { iat: NOW_SECOND_INTEGER - 60, exp: NOW_SECOND_INTEGER + 540, iss: "Iv1.client" });
  const publicCryptoKey = await crypto.subtle.importKey("spki", publicKey, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  assert.equal(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicCryptoKey, Buffer.from(signatureString, "base64url"), new TextEncoder().encode(`${headerString}.${payloadString}`)), true);
});

test("the wrapper builds the same DER as Node's PKCS#8 export, and a PKCS#8 key is used as it is", async () => {
  const { privateKey: pkcs8Pem } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "der" } });
  const pkcs8Bytes = Buffer.from(pkcs8Pem.replace(/-----[^-]+-----|\s/g, ""), "base64");
  const innerPkcs1Bytes = pkcs8Bytes.subarray(26) // 4 (SEQUENCE) + 3 (version) + 15 (algorithm) + 4 (OCTET STRING) header bytes;
  assert.deepEqual(getPkcs8BytesFromPkcs1(innerPkcs1Bytes), new Uint8Array(pkcs8Bytes));
  assert.match(await getSignedJwtString(PKCS8_PEM_STRING, "Iv1.client", NOW_SECOND_INTEGER), /^[\w-]+\.[\w-]+\.[\w-]+$/);
});

test("the manifest code is traded for the app, which is stored with its key and secret encrypted", async () => {
  const { env, bindArgList } = getFakeEnv();
  const requestList = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (urlString, init) => {
    requestList.push({ urlString, init });
    return Response.json({ id: 9, slug: "tbc-app", client_id: "Iv1.client", client_secret: "shh", pem: privateKey });
  };
  try {
    assert.equal(await createAppFromManifestCode(env, "the code"), "tbc-app");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(requestList[0].urlString, "https://api.github.com/app-manifests/the%20code/conversions");
  assert.deepEqual([requestList[0].init.method, requestList[0].init.headers.Accept, requestList[0].init.headers["User-Agent"]], ["POST", "application/vnd.github+json", "theboringcode.dev"]);
  const [appIdInteger, slugString, clientIdString, secretCipherString, pemCipherString] = bindArgList;
  assert.deepEqual([appIdInteger, slugString, clientIdString], [9, "tbc-app", "Iv1.client"]);
  assert.equal(await getDecryptedKeyString(secretCipherString, 0, SECRET_STRING), "shh");
  assert.equal(await getDecryptedKeyString(pemCipherString, 0, SECRET_STRING), privateKey);
  assert.ok(!pemCipherString.includes("PRIVATE KEY"));
});

test("an installation token is cached until 5 minutes before it expires", async () => {
  const { env } = getFakeEnv({ client_id: "Iv1.client", pem_ciphertext: await getEncryptedKeyString(privateKey, 0, SECRET_STRING) });
  const requestList = [];
  let expiresMillisecondInteger = Date.now() + 3600000;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (urlString, init) => {
    requestList.push({ urlString, init });
    return Response.json({ token: `ghs_${requestList.length}`, expires_at: new Date(expiresMillisecondInteger).toISOString() }, { status: 201 });
  };
  try {
    assert.equal(await getInstallationTokenString(env, 101), "ghs_1");
    assert.equal(await getInstallationTokenString(env, 101), "ghs_1");
    assert.equal(await getInstallationTokenString(env, 102), "ghs_2");
    assert.equal(requestList.length, 2);
    assert.equal(requestList[0].urlString, "https://api.github.com/app/installations/101/access_tokens");
    assert.deepEqual([requestList[0].init.method, requestList[0].init.headers["X-GitHub-Api-Version"]], ["POST", "2022-11-28"]);
    assert.match(requestList[0].init.headers.Authorization, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expiresMillisecondInteger = Date.now() + 4 * 60000;
    assert.equal(await getInstallationTokenString(env, 103), "ghs_3");
    assert.equal(await getInstallationTokenString(env, 103), "ghs_4");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("no app, or GitHub refusing, is an error", async () => {
  await assert.rejects(getInstallationTokenString(getFakeEnv().env, 201), /No GitHub App/);
  const { env } = getFakeEnv({ client_id: "Iv1.client", pem_ciphertext: await getEncryptedKeyString(privateKey, 0, SECRET_STRING) });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  try {
    await assert.rejects(getInstallationTokenString(env, 202), /gave no installation token \(404\)/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the installation is the app's own on the user's personal account; organization and other users' installations are ignored", async () => {
  const { env } = getFakeEnv({ app_id: 9, client_id: "Iv1.client", client_secret_ciphertext: await getEncryptedKeyString("shh", 0, SECRET_STRING) });
  const requestList = [];
  let installationList = [{ id: 1, app_id: 9, account: { id: 500 } }, { id: 2, app_id: 8, account: { id: 42 } }, { id: 3, app_id: 9, account: { id: 42 } }];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (urlString, init) => {
    requestList.push({ urlString, init });
    if (urlString === "https://github.com/login/oauth/access_token") return Response.json({ access_token: init.body.get("code") === "bad" ? undefined : "ghu_user" });
    return Response.json(urlString.includes("/user/installations") ? { installations: installationList } : { id: 42, login: "octocat" });
  };
  try {
    assert.deepEqual(await getGithubDictByCode(env, "good"), { githubLoginString: "octocat", installationIdInteger: 3 });
    assert.deepEqual([requestList[0].init.method, requestList[0].init.headers.Accept, Object.fromEntries(requestList[0].init.body)], ["POST", "application/json", { client_id: "Iv1.client", client_secret: "shh", code: "good" }]);
    assert.deepEqual(requestList.slice(1).map((request) => request.urlString), ["https://api.github.com/user", "https://api.github.com/user/installations?per_page=100"]);
    assert.equal(requestList[1].init.headers.Authorization, "Bearer ghu_user");
    installationList = [{ id: 1, app_id: 9, account: { id: 500 } }, { id: 2, app_id: 8, account: { id: 42 } }];
    assert.deepEqual(await getGithubDictByCode(env, "good"), { githubLoginString: "octocat", installationIdInteger: null });
    assert.equal(await getGithubDictByCode(env, "bad"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the repositories of an installation are listed by full name", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrlString;
  globalThis.fetch = async (urlString) => { requestedUrlString = urlString; return Response.json({ repositories: [{ full_name: "octo/a" }, { full_name: "octo/b" }] }); };
  try {
    assert.deepEqual(await getRepositoryNameList("ghs_t"), ["octo/a", "octo/b"]);
    assert.equal(requestedUrlString, "https://api.github.com/installation/repositories?per_page=100");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function getFakeEnv(appRow = null) {
  const bindArgList = [];
  const env = { KEY_ENCRYPTION_SECRET: SECRET_STRING, DB: { prepare: () => ({ first: async () => appRow, bind: (...argList) => { bindArgList.push(...argList); return { run: async () => ({}) }; } }) } };
  return { env, bindArgList };
}
