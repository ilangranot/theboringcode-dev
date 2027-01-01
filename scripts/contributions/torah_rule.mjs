// Writes a rule into the Torah's graph: the rule in its chapter (torah.ttl), and an answer that leads to it in each decision its chapter is asked about (decisions.ttl).

// Questions first, then reviews. A chapter without a "which" decision for reviews adds its answer beside the yes and the no.
const DECISION_LIST_BY_PRINCIPLE_DICT = {
  naming: ["which_name"],
  minimal_loc: ["which_size_topic", "is_code_needless"],
  structure: ["which_structure_topic", "which_structure_problem"],
  docs: ["which_docs_topic", "which_doc_problem"],
  standards: ["what_is_asked", "is_below_best_practice"],
  self_explanatory: ["which_boring_topic", "which_clarity_problem"],
};

/**
 * Names a rule from its title.
 *
 * @param {string} labelString the title, e.g. "No short names"
 * @returns {string} e.g. "no_short_names"
 */
export function getRuleIdString(labelString) {
  return labelString.toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
}

/**
 * Adds a rule.
 *
 * @param {{torahString: string, decisionString: string}} graphDict the two files
 * @param {{principle: string, label: string, rule: string, problem: string}} lessonRow the chapter, the title, the text, and what breaks it
 * @returns {{torahString: string, decisionString: string}} the two files with the rule in them
 * @throws {Error} if a rule has this name already, or the files have no such chapter or decision
 */
export function getTaughtGraphDict({ torahString, decisionString }, lessonRow) {
  const ruleIdString = getRuleIdString(lessonRow.label);
  if (`${torahString}${decisionString}`.includes(`\nt:${ruleIdString} `)) throw new Error(`The Torah has a rule named ${ruleIdString} already.`);
  return { torahString: getTorahWithRuleString(torahString, ruleIdString, lessonRow),
    decisionString: DECISION_LIST_BY_PRINCIPLE_DICT[lessonRow.principle].reduce((graphString, decisionIdString) => getGraphWithAnswerString(graphString, decisionIdString, ruleIdString, lessonRow.problem), decisionString) };
}

function getTorahWithRuleString(torahString, ruleIdString, { principle: principleString, label: labelString, rule: ruleString }) {
  const ruleMatchList = [...torahString.matchAll(new RegExp(`t:partOf t:${principleString} ;\\n  t:order (\\d+) ;`, "g"))];
  const orderInteger = getNextOrderInteger(ruleMatchList, principleString);
  // The chapter's last rule ends at the next statement about something else.
  const lastRuleIndexInteger = ruleMatchList.at(-1).index;
  const ruleLengthInteger = torahString.slice(lastRuleIndexInteger).search(/\.\n(?=\nt:|$)/) + ".\n".length;
  const endInteger = lastRuleIndexInteger + ruleLengthInteger;
  return `${torahString.slice(0, endInteger)}
t:${ruleIdString} a t:Rule ;
  rdfs:label ${getTurtleString(labelString)} ;
  t:partOf t:${principleString} ;
  t:order ${orderInteger} ;
  t:text ${getTurtleString(ruleString)} .
${torahString.slice(endInteger)}`;
}

function getGraphWithAnswerString(graphString, decisionIdString, ruleIdString, problemString) {
  const answerMatchList = [...graphString.matchAll(new RegExp(`^t:${decisionIdString}__.* t:order (\\d+) ;.*\\n`, "gm"))];
  const orderInteger = getNextOrderInteger(answerMatchList, decisionIdString);
  const endInteger = answerMatchList.at(-1).index + answerMatchList.at(-1)[0].length;
  return `${graphString.slice(0, endInteger)}t:${decisionIdString}__${ruleIdString} a t:Answer ; t:fromDecision t:${decisionIdString} ; t:order ${orderInteger} ; t:key "${ruleIdString}" ; rdfs:label ${getTurtleString(problemString)} ; t:next t:${ruleIdString} .\n${graphString.slice(endInteger)}`;
}

function getNextOrderInteger(orderMatchList, nameString) {
  if (!orderMatchList.length) throw new Error(`The Torah has no ${nameString}.`);
  return Math.max(...orderMatchList.map(([, orderString]) => Number(orderString))) + 1;
}

// JSON's escapes are Turtle's too.
function getTurtleString(textString) {
  return JSON.stringify(textString);
}
