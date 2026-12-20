// /graph's Markdown tab (R&D): turns any query result into Markdown, so you see what an agent would read if we generated it from that query.
// CONSTRUCT/DESCRIBE: one section per subject (rdfs:label or t:title as heading, rdfs:comment, t:text or t:code as body, other properties
// as bullets), nested by t:partOf, top to bottom by t:order. SELECT: a table. ASK: true or false. Rendered with marked; the raw Markdown is below it.
const RDFS_NAMESPACE_STRING = "http://www.w3.org/2000/01/rdf-schema#";
const LABEL_PREDICATE_REGEX = new RegExp(`^(${RDFS_NAMESPACE_STRING}label|.*[#/]title)$`);
const BODY_PREDICATE_REGEX = new RegExp(`^(${RDFS_NAMESPACE_STRING}comment|.*[#/](text|code))$`);
const PARENT_PREDICATE_REGEX = /[#/]partOf$/;
const ORDER_PREDICATE_REGEX = /[#/]order$/;
const CODE_LINE_REGEX = /^\s{2,}(?!- )\S|[;{]\s*$|^(#|---)/m;

/**
 * Builds Markdown from a SPARQL result.
 *
 * @param {{statementList?: Array<{subject: {value: string}, predicate: {value: string}, object: {value: string, termType: string}}>, variableStringList?: string[],
 *   bindingList?: object[], isTrue?: boolean}} resultDict the result's triples (CONSTRUCT, DESCRIBE), variables and bindings (SELECT), or boolean (ASK)
 * @returns {string} the Markdown
 */
export function getMarkdownStringFromResult({ statementList = [], variableStringList = [], bindingList = [], isTrue }) {
  if (statementList.length) return getTripleMarkdownString(statementList);
  if (variableStringList.length) return getTableMarkdownString(variableStringList, bindingList);
  return isTrue === undefined ? "_No results._\n" : `**${isTrue}**\n`;
}

/**
 * Registers the Markdown tab with Yasgui's result view. Call before creating Yasgui.
 *
 * @param {object} Yasgui the Yasgui global
 * @param {object} marked the marked global, which renders the Markdown
 */
export function registerMarkdownPlugin(Yasgui, marked) {
  Yasgui.Yasr.registerPlugin("Markdown", class {
    priority = 1;
    label = "Markdown";
    constructor(yasr) {
      this.yasr = yasr;
    }
    canHandleResults() {
      return Boolean(this.yasr.results && !this.yasr.results.hasError());
    }
    getIcon() {
      return Object.assign(document.createElement("span"), { textContent: "M↓", style: "margin-right: 4px; font-weight: 700" });
    }
    draw() {
      const resultsParser = this.yasr.results;
      const markdownString = getMarkdownStringFromResult(resultsParser.getType() === "json"
        ? { variableStringList: resultsParser.getVariables(), bindingList: resultsParser.getBindings(), isTrue: resultsParser.getBoolean() }
        : { statementList: resultsParser.getStatements() });
      this.yasr.resultsEl.innerHTML = `<article class="graph-markdown">${marked.parse(markdownString)}</article><details><summary>raw Markdown</summary><pre></pre></details>`;
      this.yasr.resultsEl.querySelector("details pre").textContent = markdownString;
    }
  });
}

function getTripleMarkdownString(statementList) {
  const nodeDict = {};
  const getNode = (iriString) => nodeDict[iriString] ??= { labelString: getLocalNameString(iriString), bodyStringList: [], parentIriString: null, orderNumber: Infinity, propertyStringList: [], childList: [] };
  for (const { subject, predicate, object } of statementList) {
    const node = getNode(subject.value);
    if (LABEL_PREDICATE_REGEX.test(predicate.value)) node.labelString = object.value;
    else if (BODY_PREDICATE_REGEX.test(predicate.value)) node.bodyStringList.push(object.value);
    else if (PARENT_PREDICATE_REGEX.test(predicate.value)) node.parentIriString = object.value;
    else if (ORDER_PREDICATE_REGEX.test(predicate.value)) node.orderNumber = Number(object.value);
    else node.propertyStringList.push(`- **${getLocalNameString(predicate.value)}**: ${object.termType === "Literal" ? object.value : getLocalNameString(object.value)}`);
  }
  const nodeList = Object.values(nodeDict).sort((firstNode, secondNode) => firstNode.orderNumber - secondNode.orderNumber);
  nodeList.filter((node) => node.parentIriString).forEach((node) => getNode(node.parentIriString).childList.push(node));
  return nodeList.filter((node) => !node.parentIriString).map((node) => getNodeMarkdownString(node, 2)).join("\n");
}

function getNodeMarkdownString(node, depthInteger) {
  const bodyString = node.bodyStringList.map((bodyItemString) => (CODE_LINE_REGEX.test(bodyItemString) ? `\`\`\`\n${bodyItemString}\n\`\`\`` : bodyItemString)).join("\n\n");
  const partStringList = [`${"#".repeat(Math.min(depthInteger, 6))} ${node.labelString}`, bodyString, node.propertyStringList.join("\n")].filter(Boolean);
  return [`${partStringList.join("\n\n")}\n`, ...node.childList.map((childNode) => getNodeMarkdownString(childNode, depthInteger + 1))].join("\n");
}

function getTableMarkdownString(variableStringList, bindingList) {
  const getCellString = (binding, variableString) => (binding[variableString]?.value ?? "").replace(/\|/g, "\\|").replace(/\n/g, "<br>");
  return [`| ${variableStringList.join(" | ")} |`, `|${variableStringList.map(() => " --- |").join("")}`,
    ...bindingList.map((binding) => `| ${variableStringList.map((variableString) => getCellString(binding, variableString)).join(" | ")} |`)].join("\n") + "\n";
}

function getLocalNameString(iriString) {
  return iriString.split(/[#/]/).pop() || iriString;
}
