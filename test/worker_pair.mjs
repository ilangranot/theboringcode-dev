// Starts the website's Worker next to a stub of the MCP Worker, bound to each other as in production.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unstable_startWorker } from "wrangler";

/**
 * Starts both Workers.
 *
 * @param {object} [bindingDict] extra bindings for the website's Worker, in wrangler's format
 * @returns {Promise<{siteWorker: object, dispose: () => Promise<void>}>} the website's Worker, on https://theboringcode.dev, and what stops both
 */
export async function getStartedWorkerPair(bindingDict = {}) {
  const devDict = { persist: false, server: { port: 0 }, inspector: false, registry: mkdtempSync(join(tmpdir(), "worker-registry-")) };
  const siteWorker = await unstable_startWorker({ config: "wrangler.jsonc", bindings: bindingDict, dev: { ...devDict, origin: { hostname: "theboringcode.dev", secure: true } } });
  await siteWorker.ready;
  const mcpWorker = await unstable_startWorker({ config: "test/mcp_worker_stub/wrangler.jsonc", dev: devDict });
  await mcpWorker.ready;
  return { siteWorker, dispose: () => Promise.all([siteWorker.dispose(), mcpWorker.dispose()]) };
}
