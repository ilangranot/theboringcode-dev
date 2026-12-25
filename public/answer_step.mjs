// The last step of a prompt's path on /decisions: what TBC answered. Loaded when the prompt is opened, because answers are long.
import { getElement, getParentElement } from "./page_element.mjs";

const NOT_KEPT_STRING = "No answer is kept for this one: it came before answers were kept, it is over 30 days old, or TBC gave none.";
const NO_FINDINGS_STRING = "(empty: the review had nothing to report)";
const FAILED_STRING = "The answer couldn't be loaded. Close this and try again.";

/**
 * Shows the answer to a call, as a step that fills itself once the answer has loaded.
 *
 * @param {{idInteger: number}} callRow the call, from /api/decisions
 * @returns {HTMLElement} the step
 */
export function getAnswerStepElement({ idInteger }) {
  const textElement = getElement("div", "path-text", "Loading…");
  getAnswerTextString(idInteger).then((answerTextString) => { textElement.textContent = answerTextString; });
  return getParentElement("div", "path-step", [getElement("div", "text-secondary", "TBC's answer"), textElement]);
}

async function getAnswerTextString(idInteger) {
  try {
    const answerResponse = await fetch(`/api/decisions/answer?id=${idInteger}`);
    if (!answerResponse.ok) return FAILED_STRING;
    const { answerString } = await answerResponse.json();
    return answerString === null ? NOT_KEPT_STRING : answerString || NO_FINDINGS_STRING;
  } catch {
    return FAILED_STRING;
  }
}
