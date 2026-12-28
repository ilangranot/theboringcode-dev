// The Torah's pages: /the_torah.md, /the_torah/01_naming.md and so on, and /llms-full.txt. Rendered from the graph on request; no file holds them.
import { getPrincipleMarkdownList, getWholeTorahMarkdownString } from "theboringcode-mcp/src/agent/torah_markdown.js";
import { getTorahStore } from "theboringcode-mcp/src/sparql/sparql_endpoint.js";

const PRINCIPLE_DIR_PATH_STRING = "/the_torah/";

/**
 * Gets the text of a page that has the Torah in it.
 *
 * @param {string} pathString the page's path, e.g. "/the_torah/01_naming.md"
 * @param {object} workerEnvironment Worker env with the ASSETS binding
 * @returns {Promise<string|undefined>} the page's text; undefined if the path is not one of these pages
 */
export async function getTorahPageString(pathString, workerEnvironment) {
  if (pathString === "/the_torah.md") return getWholeTorahMarkdownString(await getTorahStore(workerEnvironment));
  if (pathString === "/llms-full.txt") return getLlmsFullString(workerEnvironment);
  if (!pathString.startsWith(PRINCIPLE_DIR_PATH_STRING)) return undefined;
  return getPrincipleMarkdownList(await getTorahStore(workerEnvironment))
    .find(({ fileNameString }) => pathString === `${PRINCIPLE_DIR_PATH_STRING}${fileNameString}`)?.markdownString;
}

async function getLlmsFullString(workerEnvironment) {
  const pageMarkdownList = await Promise.all([
    getAssetString("/index.md", workerEnvironment),
    getTorahPageString("/the_torah.md", workerEnvironment),
    getAssetString("/graph.md", workerEnvironment),
    getAssetString("/claude-md-ignored.md", workerEnvironment),
  ]);
  return pageMarkdownList.map(getPageWithIndexPointerString).join("\n");
}

async function getAssetString(pathString, workerEnvironment) {
  return (await workerEnvironment.ASSETS.fetch(new Request(`https://assets.local${pathString}`))).text();
}

function getPageWithIndexPointerString(pageMarkdownString) {
  return pageMarkdownString.replace(/\n---\n/, "\n---\n\n> Site index: https://theboringcode.dev/llms.txt\n");
}
