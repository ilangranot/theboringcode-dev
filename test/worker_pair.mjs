// Starts the website's Worker next to a stub of the MCP Worker, bound to each other as in production.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { unstable_startWorker } from "wrangler";

const MAX_CONNECT_TRY_INTEGER = 100;
const CONNECT_WAIT_MILLISECOND_INTEGER = 100;

/**
 * Starts both Workers, and waits until the website reaches the other one.
 *
 * @param {object} [bindingDict] extra bindings for the website's Worker, in wrangler's format
 * @returns {Promise<{siteWorker: object, dispose: () => Promise<void>}>} the website's Worker, on https://theboringcode.dev, and what stops both
 * @throws {Error} when the website can't reach the MCP Worker within 10 seconds
 */
export async function getStartedWorkerPair(bindingDict = {}) {
  const devDict = { persist: false, server: { port: 0 }, inspector: false, registry: mkdtempSync(join(tmpdir(), "worker-registry-")) };
  const siteWorker = await unstable_startWorker({ config: "wrangler.jsonc", bindings: bindingDict, dev: { ...devDict, origin: { hostname: "theboringcode.dev", secure: true } } });
  await siteWorker.ready;
  const mcpWorker = await unstable_startWorker({ config: "test/mcp_worker_stub/wrangler.jsonc", dev: devDict });
  await mcpWorker.ready;
  await waitUntilConnected(siteWorker);
  return { siteWorker, dispose: () => Promise.all([siteWorker.dispose(), mcpWorker.dispose()]) };
}

// Both are ready before wrangler has connected them; until then the website answers 503 for the MCP Worker.
async function waitUntilConnected(siteWorker) {
  for (let tryInteger = 0; tryInteger < MAX_CONNECT_TRY_INTEGER; tryInteger++) {
    const mcpResponse = await siteWorker.fetch("https://theboringcode.dev/mcp", { method: "POST" });
    await mcpResponse.text();
    if (mcpResponse.status !== 503) return;
    await wait(CONNECT_WAIT_MILLISECOND_INTEGER);
  }
  throw new Error("The website's Worker never reached the MCP Worker.");
}
