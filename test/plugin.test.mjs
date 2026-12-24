// The Claude Code plugin and its marketplace: valid JSON, names that match, and every file they point at exists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const getJsonDict = (pathString) => JSON.parse(readFileSync(pathString, "utf8"));

test("the marketplace lists the plugin by its own name, and the plugin's MCP server, hook and skill exist", () => {
  const marketplaceDict = getJsonDict(".claude-plugin/marketplace.json");
  const pluginDict = getJsonDict("plugin/.claude-plugin/plugin.json");
  assert.deepEqual([marketplaceDict.plugins[0].name, marketplaceDict.plugins[0].source], [pluginDict.name, "./plugin"]);
  assert.equal(getJsonDict("plugin/.mcp.json").mcpServers.theboringcode.url, "https://mcp.theboringcode.dev/mcp");
  assert.match(getJsonDict("plugin/hooks/hooks.json").hooks.Stop[0].hooks[0].command, /\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/torah_review\.sh/);
  assert.ok(existsSync("plugin/scripts/torah_review.sh") && existsSync("plugin/skills/boring-code/SKILL.md"));
  assert.equal(readFileSync("public/hooks/torah_review.sh", "utf8"), readFileSync("plugin/scripts/torah_review.sh", "utf8"));
});
