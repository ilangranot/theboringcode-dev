// Builds ./public from ./content and the theboringcode-mcp package, which has the Torah's graph: index.html, *.md twins, llms.txt, the ontology.
// The Torah's own pages are not files: src/pages/torah_page.js renders them from the graph.
import { readFileSync, writeFileSync, copyFileSync, cpSync, mkdirSync } from "node:fs";
import { getValidTorahStore, ONTOLOGY_DIR_STRING } from "theboringcode-mcp/scripts/ontology/torah_graph.mjs";
import { getPrincipleMarkdownList } from "theboringcode-mcp/src/agent/torah_markdown.js";

const principleMarkdownList = getPrincipleMarkdownList(await getValidTorahStore());
cpSync(ONTOLOGY_DIR_STRING, "public/ontology", { recursive: true });
writeFileSync("public/index.html", getIndexHtmlString());
mkdirSync("public/vendor", { recursive: true });
copyFileSync("node_modules/@tabler/core/dist/css/tabler.min.css", "public/vendor/tabler.min.css");
copyFileSync("node_modules/vis-network/standalone/esm/vis-network.min.mjs", "public/vendor/vis-network.min.mjs");
copyFileSync("node_modules/vis-network/LICENSE-MIT", "public/vendor/vis-network-MIT.txt");
copyFileSync("content/index.md", "public/index.md");
copyFileSync("plugin/scripts/torah_review.sh", "public/hooks/torah_review.sh");
copyFileSync("content/graph.md", "public/graph.md");
copyFileSync("content/claude-md-ignored.md", "public/claude-md-ignored.md");
copyFileSync("content/llms.txt", "public/llms.txt");
console.log("built index.html, index.md, graph.md, claude-md-ignored.md, llms.txt and the ontology");

function getIndexHtmlString() {
  const torahLsHtmlString = principleMarkdownList.map(({ fileNameString }) => `<a href="/the_torah/${fileNameString}">${fileNameString}</a>`).join("");
  return readFileSync("content/index.html", "utf8")
    .replace("<!-- the_torah_ls -->", `<p class="ls">${torahLsHtmlString}</p>`)
    .replaceAll("<!-- build_time -->", new Date().toISOString().replace(/\.\d{3}Z$/, "Z"));
}
