// /graph's Markdown tab: triples become nested sections, SELECT a table, ASK a boolean.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMarkdownStringFromResult } from "../public/graph_markdown.mjs";

const T_STRING = "https://theboringcode.dev/ontology#";
const LABEL_STRING = "http://www.w3.org/2000/01/rdf-schema#label";
const COMMENT_STRING = "http://www.w3.org/2000/01/rdf-schema#comment";

test("triples become sections nested by partOf, with code and Markdown examples fenced", () => {
  const statementList = [
    getStatement(`${T_STRING}naming`, LABEL_STRING, "Naming"),
    getStatement(`${T_STRING}booleans`, `${T_STRING}partOf`, `${T_STRING}naming`, "NamedNode"),
    getStatement(`${T_STRING}booleans`, LABEL_STRING, "Booleans"),
    getStatement(`${T_STRING}booleans`, COMMENT_STRING, "Booleans are always isSomeBoolean."),
    getStatement(`${T_STRING}java_example`, `${T_STRING}partOf`, `${T_STRING}naming`, "NamedNode"),
    getStatement(`${T_STRING}java_example`, COMMENT_STRING, "boolean isOverdue = true;"),
    getStatement(`${T_STRING}skill_template`, `${T_STRING}partOf`, `${T_STRING}naming`, "NamedNode"),
    getStatement(`${T_STRING}skill_template`, COMMENT_STRING, "---\nname: x\n---\n# Lessons"),
  ];
  assert.equal(getMarkdownStringFromResult({ statementList }),
    "## Naming\n\n### Booleans\n\nBooleans are always isSomeBoolean.\n\n### java_example\n\n```\nboolean isOverdue = true;\n```\n\n### skill_template\n\n```\n---\nname: x\n---\n# Lessons\n```\n");
});

test("SELECT is a table with | escaped; ASK is a boolean; nothing says so", () => {
  const bindingList = [{ title: { value: "Naming" }, note: { value: "a|b" } }, { title: { value: "Docs" } }];
  assert.equal(getMarkdownStringFromResult({ variableStringList: ["title", "note"], bindingList }),
    "| title | note |\n| --- | --- |\n| Naming | a\\|b |\n| Docs |  |\n");
  assert.equal(getMarkdownStringFromResult({ isTrue: true }), "**true**\n");
  assert.equal(getMarkdownStringFromResult({}), "_No results._\n");
});

function getStatement(subjectString, predicateString, objectString, termTypeString = "Literal") {
  return { subject: { value: subjectString }, predicate: { value: predicateString }, object: { value: objectString, termType: termTypeString } };
}
