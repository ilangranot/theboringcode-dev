// Builds ./public from ./content: index.html (with the_torah), *.md twins, llms.txt, llms-full.txt, the ontology.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, cpSync } from "node:fs";
import { marked } from "marked";
import { getValidTorahStore, getPrincipleMarkdownList } from "./ontology/torah_graph.mjs";

const principleMarkdownList = getPrincipleMarkdownList(await getValidTorahStore());

mkdirSync("public/the_torah", { recursive: true });
principleMarkdownList.forEach(({ fileNameString, markdownString }) => writeFileSync(`public/the_torah/${fileNameString}`, markdownString));
writeFileSync("public/the_torah.md", getTorahMarkdownString());
cpSync("content/ontology", "public/ontology", { recursive: true });
writeFileSync("public/index.html", getIndexHtmlString());
copyFileSync("content/index.md", "public/index.md");
copyFileSync("content/graph.md", "public/graph.md");
copyFileSync("content/llms.txt", "public/llms.txt");
writeFileSync("public/llms-full.txt", getLlmsFullString());
console.log(`built index.html, index.md, the_torah.md (${principleMarkdownList.length} files, from the ontology), llms.txt, llms-full.txt`);

function getTorahMarkdownString() {
  const torahBodyString = principleMarkdownList.map(({ markdownString }) => markdownString).join("\n");
  return `---\ntitle: The Torah\ndescription: The principles of writing boring code.\nurl: https://theboringcode.dev/the_torah.md\n---\n\n# The Torah\n\n> This is the Torah. This is a major part of writing boring code.\n\n${torahBodyString}`;
}

function getIndexHtmlString() {
  const torahLsHtmlString = principleMarkdownList.map(({ fileNameString }) => `<a href="#${fileNameString}">${fileNameString}</a>`).join("");
  const torahCatHtmlString = principleMarkdownList.map(({ fileNameString, markdownString }) =>
    `<section id="${fileNameString}"><p class="cmd"><span class="p">&gt;</span> cat the_torah/${fileNameString}</p>${marked.parse(markdownString)}</section>`
  ).join("\n");
  return readFileSync("content/index.html", "utf8")
    .replace("<!-- the_torah_ls -->", `<p class="ls">${torahLsHtmlString}</p>`)
    .replace("<!-- the_torah_cat -->", torahCatHtmlString)
    .replaceAll("<!-- build_time -->", new Date().toISOString().replace(/\.\d{3}Z$/, "Z"));
}

function getLlmsFullString() {
  const pageMarkdownList = ["index.md", "the_torah.md", "graph.md"].map((fileNameString) => readFileSync(`public/${fileNameString}`, "utf8"));
  return pageMarkdownList.map(getPageWithIndexPointerString).join("\n");
}

function getPageWithIndexPointerString(pageMarkdownString) {
  return pageMarkdownString.replace(/\n---\n/, "\n---\n\n> Site index: https://theboringcode.dev/llms.txt\n");
}
