// Writes a rule into the Torah's graph: the rule in its chapter (torah.ttl), and an answer that leads to it for questions and one for reviews (decisions.ttl).

// Where a question, and where a review, can reach a new rule of each chapter.
const DECISION_DICT_BY_PRINCIPLE_DICT = {
  naming: { topicDecisionIdString: "which_naming_topic", problemDecisionIdString: "is_type_missing" },
  minimal_loc: { topicDecisionIdString: "which_size_topic", problemDecisionIdString: "is_code_needless" },
  structure: { topicDecisionIdString: "which_structure_topic", problemDecisionIdString: "which_structure_problem" },
  docs: { topicDecisionIdString: "which_docs_topic", problemDecisionIdString: "which_doc_problem" },
  standards: { topicDecisionIdString: "what_is_asked", problemDecisionIdString: "is_below_best_practice" },
  self_explanatory: { topicDecisionIdString: "which_boring_topic", problemDecisionIdString: "which_clarity_problem" },
};
// Answers for when no other one fits: a new answer goes above them.
const LAST_ANSWER_KEY_LIST = ["no", "none", "other_engineering"];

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
  const { topicDecisionIdString, problemDecisionIdString } = DECISION_DICT_BY_PRINCIPLE_DICT[lessonRow.principle];
  const topicGraphString = getGraphWithAnswerString(decisionString, topicDecisionIdString, ruleIdString, lessonRow.label);
  return { torahString: getTorahWithRuleString(torahString, ruleIdString, lessonRow), decisionString: getGraphWithAnswerString(topicGraphString, problemDecisionIdString, ruleIdString, lessonRow.problem) };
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

function getGraphWithAnswerString(graphString, decisionIdString, ruleIdString, labelString) {
  const answerLineList = graphString.match(new RegExp(`^t:${decisionIdString}__.*\\n`, "gm"));
  if (!answerLineList) throw new Error(`The Torah has no ${decisionIdString}.`);
  const newLineString = `t:${decisionIdString}__${ruleIdString} a t:Answer ; t:fromDecision t:${decisionIdString} ; t:order 0 ; t:key "${ruleIdString}" ; rdfs:label ${getTurtleString(labelString)} ; t:next t:${ruleIdString} .\n`;
  const lastAnswerIndexInteger = answerLineList.findIndex((lineString) => LAST_ANSWER_KEY_LIST.some((keyString) => lineString.includes(` t:key "${keyString}" `)));
  const newLineList = answerLineList.toSpliced(lastAnswerIndexInteger < 0 ? answerLineList.length : lastAnswerIndexInteger, 0, newLineString);
  const numberedLineList = newLineList.map((lineString, indexInteger) => lineString.replace(/ t:order \d+ /, ` t:order ${indexInteger + 1} `));
  return graphString.replace(answerLineList.join(""), () => numberedLineList.join(""));
}

function getNextOrderInteger(orderMatchList, nameString) {
  if (!orderMatchList.length) throw new Error(`The Torah has no ${nameString}.`);
  return Math.max(...orderMatchList.map(([, orderString]) => Number(orderString))) + 1;
}

// JSON's escapes are Turtle's too.
function getTurtleString(textString) {
  return JSON.stringify(textString);
}
