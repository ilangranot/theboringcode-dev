// The free trial: a new account starts with about $1.50 of our agent. How it is metered is tested in theboringcode-mcp.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { unstable_startWorker } from "wrangler";

const SITE_URL_STRING = "https://theboringcode.dev";
const TEST_TRIAL_KEY_STRING = "sk-ant-test-trial-key-not-real-000000";
let siteWorker;

before(async () => {
  siteWorker = await unstable_startWorker({
    config: "wrangler.jsonc",
    bindings: { KEY_ENCRYPTION_SECRET: { type: "plain_text", value: randomBytes(32).toString("base64") }, TRIAL_ANTHROPIC_API_KEY: { type: "plain_text", value: TEST_TRIAL_KEY_STRING } },
    dev: { server: { port: 0 }, inspector: false, persist: false, origin: { hostname: "theboringcode.dev", secure: true } },
  });
  await siteWorker.ready;
});
after(() => siteWorker?.dispose());

test("a new account starts with $1.50 of trial when the trial key is set", async () => {
  const signupResponse = await siteWorker.fetch(`${SITE_URL_STRING}/api/signup`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: SITE_URL_STRING, "CF-Connecting-IP": `10.7.${randomBytes(2).join(".")}` },
    body: JSON.stringify({ username: `trial_${randomBytes(5).toString("hex")}`, password: "correct horse battery staple" }),
  });
  assert.equal((await signupResponse.json()).trialLeftCentInteger, 150);
  const meDict = await (await siteWorker.fetch(`${SITE_URL_STRING}/api/me`, { headers: { Cookie: signupResponse.headers.get("set-cookie").split(";")[0] } })).json();
  assert.equal(meDict.trialLeftCentInteger, 150);
});
