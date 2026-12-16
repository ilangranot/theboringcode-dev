// Builds ./public from ./content: index.html (with the_torah), *.md twins, llms.txt, llms-full.txt.
import { readdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { marked } from "marked";

const TORAH_DIR_STRING = "content/the_torah";
const torahFileNameList = readdirSync(TORAH_DIR_STRING).filter((fileNameString) => fileNameString.endsWith(".md")).sort();

writeFileSync("public/the_torah.md", getTorahMarkdownString());
writeFileSync("public/index.html", getIndexHtmlString());
copyFileSync("content/index.md", "public/index.md");
copyFileSync("content/llms.txt", "public/llms.txt");
writeFileSync("public/llms-full.txt", getLlmsFullString());
console.log(`built index.html, index.md, the_torah.md (${torahFileNameList.length} files), llms.txt, llms-full.txt`);

function getTorahMarkdownString() {
  const torahBodyString = torahFileNameList.map(getTorahFileString).join("\n");
  return `---\ntitle: The Torah\ndescription: The principles of writing boring code.\nurl: https://theboringcode.dev/the_torah.md\n---\n\n# The Torah\n\n> This is the Torah. This is a major part of writing boring code.\n\n${torahBodyString}`;
}

function getIndexHtmlString() {
  const torahLsHtmlString = torahFileNameList.map((fileNameString) => `<a href="#${fileNameString}">${fileNameString}</a>`).join("");
  const torahCatHtmlString = torahFileNameList.map((fileNameString) =>
    `<section id="${fileNameString}"><p class="cmd"><span class="p">&gt;</span> cat the_torah/${fileNameString}</p>${marked.parse(getTorahFileString(fileNameString))}</section>`
  ).join("\n");
  return readFileSync("content/index.html", "utf8")
    .replace("<!-- the_torah_ls -->", `<p class="ls">${torahLsHtmlString}</p>`)
    .replace("<!-- the_torah_cat -->", torahCatHtmlString);
}

function getLlmsFullString() {
  const pageMarkdownList = [readFileSync("public/index.md", "utf8"), readFileSync("public/the_torah.md", "utf8")];
  return pageMarkdownList.map(getPageWithIndexPointerString).join("\n");
}

function getTorahFileString(fileNameString) {
  return readFileSync(`${TORAH_DIR_STRING}/${fileNameString}`, "utf8");
}

function getPageWithIndexPointerString(pageMarkdownString) {
  return pageMarkdownString.replace(/\n---\n/, "\n---\n\n> Site index: https://theboringcode.dev/llms.txt\n");
}
