// The GitHub App: manifest conversion, the OAuth connect and the repository list, with fetch stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { getEncryptedKeyString, getDecryptedKeyString } from "../src/account/account_crypto.js";
import { createAppFromManifestCode, getGithubDictByCode, getManifestDict, getRepositoryNameList } from "../src/account/github_app.js";

const SECRET_STRING = randomBytes(32).toString("base64");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" } });

test("the manifest asks for read-only access, no webhooks, and names the staging app apart", () => {
  const manifestDict = getManifestDict("https://theboringcode.dev", false);
  assert.deepEqual([manifestDict.name, manifestDict.redirect_url, manifestDict.callback_urls, manifestDict.setup_url], ["theboringcode.dev", "https://theboringcode.dev/api/github/app-created", ["https://theboringcode.dev/api/github/callback"], "https://theboringcode.dev/api/github/connect"]);
  assert.deepEqual(manifestDict.default_permissions, { contents: "read", pull_requests: "read", metadata: "read" });
  assert.deepEqual([manifestDict.hook_attributes, manifestDict.default_events, manifestDict.request_oauth_on_install, manifestDict.setup_on_update, manifestDict.public], [{ url: "https://theboringcode.dev/api/github/webhook", active: false }, [], false, true, true]);
  assert.equal(getManifestDict("https://staging.theboringcode.dev", true).name, "theboringcode.dev staging");
});

test("the manifest code is traded for the app, which is stored with its key and secret encrypted", async () => {
  const { env: testWorkerEnvironment, bindArgList } = getFakeEnv();
  const requestList = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (urlString, requestOptionsDict) => {
    requestList.push({ urlString, init: requestOptionsDict });
    return Response.json({ id: 9, slug: "tbc-app", client_id: "Iv1.client", client_secret: "shh", pem: privateKey });
  };
  try {
    assert.equal(await createAppFromManifestCode(testWorkerEnvironment, "the code"), "tbc-app");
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

test("the user's token and the app's installations they can reach are found, organizations included; other apps' installations are ignored", async () => {
  const { env: testWorkerEnvironment } = getFakeEnv({ app_id: 9, client_id: "Iv1.client", client_secret_ciphertext: await getEncryptedKeyString("shh", 0, SECRET_STRING) });
  const requestList = [];
  let installationList = [{ id: 1, app_id: 9, account: { id: 500 } }, { id: 2, app_id: 8, account: { id: 42 } }, { id: 3, app_id: 9, account: { id: 42 } }];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (urlString, requestOptionsDict) => {
    requestList.push({ urlString, init: requestOptionsDict });
    if (urlString === "https://github.com/login/oauth/access_token") return Response.json(requestOptionsDict.body.get("code") === "bad" ? { error: "bad_verification_code" } : { access_token: "ghu_user", refresh_token: "ghr_user", expires_in: 28800 });
    return Response.json(urlString.includes("/user/installations") ? { installations: installationList } : { id: 42, login: "octocat" });
  };
  try {
    assert.deepEqual(await getGithubDictByCode(testWorkerEnvironment, "good"), { githubLoginString: "octocat", installationIdInteger: 1, tokenDict: { access_token: "ghu_user", refresh_token: "ghr_user", expires_in: 28800 } });
    assert.deepEqual([requestList[0].init.method, requestList[0].init.headers.Accept, Object.fromEntries(requestList[0].init.body)], ["POST", "application/json", { client_id: "Iv1.client", client_secret: "shh", code: "good" }]);
    assert.deepEqual(requestList.slice(1).map((request) => request.urlString), ["https://api.github.com/user", "https://api.github.com/user/installations?per_page=100"]);
    assert.equal(requestList[1].init.headers.Authorization, "Bearer ghu_user");
    installationList = [{ id: 2, app_id: 8, account: { id: 42 } }];
    assert.equal((await getGithubDictByCode(testWorkerEnvironment, "good")).installationIdInteger, null);
    assert.equal(await getGithubDictByCode(testWorkerEnvironment, "bad"), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("the repositories of every installation the user can reach are listed by full name", async () => {
  const { env: testWorkerEnvironment } = getFakeEnv({ app_id: 9 });
  const requestedList = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (urlString, requestOptionsDict) => {
    requestedList.push([urlString, requestOptionsDict.headers.Authorization]);
    return Response.json(urlString.includes("/repositories") ? { repositories: [{ full_name: `octo/${urlString.match(/installations\/(\d+)/)[1]}` }] } : { installations: [{ id: 1, app_id: 9 }, { id: 2, app_id: 8 }, { id: 3, app_id: 9 }] });
  };
  try {
    assert.deepEqual(await getRepositoryNameList(testWorkerEnvironment, "ghu_t"), ["octo/1", "octo/3"]);
    assert.deepEqual(requestedList.map(([urlString]) => urlString), ["https://api.github.com/user/installations?per_page=100", "https://api.github.com/user/installations/1/repositories?per_page=100", "https://api.github.com/user/installations/3/repositories?per_page=100"]);
    assert.ok(requestedList.every(([, authorizationString]) => authorizationString === "Bearer ghu_t"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function getFakeEnv(appRow = null) {
  const bindArgList = [];
  const testWorkerEnvironment = { KEY_ENCRYPTION_SECRET: SECRET_STRING, DB: { prepare: () => ({ first: async () => appRow, bind: (...argList) => { bindArgList.push(...argList); return { run: async () => ({}) }; } }) } };
  return { env: testWorkerEnvironment, bindArgList };
}
