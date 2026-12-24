// Builds ./public from ./content: index.html (with the_torah), *.md twins, llms.txt, llms-full.txt, the ontology.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, cpSync } from "node:fs";
import { getValidTorahStore, getPrincipleMarkdownList } from "./ontology/torah_graph.mjs";

const principleMarkdownList = getPrincipleMarkdownList(await getValidTorahStore());

mkdirSync("public/the_torah", { recursive: true });
principleMarkdownList.forEach(({ fileNameString, markdownString }) => writeFileSync(`public/the_torah/${fileNameString}`, markdownString));
writeFileSync("public/the_torah.md", getTorahMarkdownString());
cpSync("content/ontology", "public/ontology", { recursive: true });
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
writeFileSync("public/llms-full.txt", getLlmsFullString());
console.log(`built index.html, index.md, the_torah.md (${principleMarkdownList.length} files, from the ontology), claude-md-ignored.md, llms.txt, llms-full.txt`);

function getTorahMarkdownString() {
  const torahBodyString = principleMarkdownList.map(({ markdownString }) => markdownString).join("\n");
  return `---\ntitle: The Torah\ndescription: The principles of writing boring code.\nurl: https://theboringcode.dev/the_torah.md\n---\n\n# The Torah\n\n> This is the Torah. This is a major part of writing boring code.\n\n${torahBodyString}`;
}

function getIndexHtmlString() {
  const torahLsHtmlString = principleMarkdownList.map(({ fileNameString }) => `<a href="/the_torah/${fileNameString}">${fileNameString}</a>`).join("");
  return readFileSync("content/index.html", "utf8")
    .replace("<!-- the_torah_ls -->", `<p class="ls">${torahLsHtmlString}</p>`)
    .replaceAll("<!-- build_time -->", new Date().toISOString().replace(/\.\d{3}Z$/, "Z"));
}

function getLlmsFullString() {
  const pageMarkdownList = ["index.md", "the_torah.md", "graph.md", "claude-md-ignored.md"].map((fileNameString) => readFileSync(`public/${fileNameString}`, "utf8"));
  return pageMarkdownList.map(getPageWithIndexPointerString).join("\n");
}

function getPageWithIndexPointerString(pageMarkdownString) {
  return pageMarkdownString.replace(/\n---\n/, "\n---\n\n> Site index: https://theboringcode.dev/llms.txt\n");
}
