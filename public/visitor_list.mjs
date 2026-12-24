// The list on /decisions: every visitor, their sessions, and the prompts in each. A click picks one; the arrow only folds.
import { getCallDetailString, getCallKindCountList, getCountString, getPromptLabelString, getSessionPurposeString, getTimeString, getVisitorLabelString } from "./decision_labels.mjs";
import { getVisitorList } from "./decision_stats.mjs";
import { getButtonElement, getElement, getParentElement } from "./page_element.mjs";
import { getVisitorKindDict } from "./visitor_kind.mjs";

const CALL_KIND_COLOR_DICT = { path: "green", rules: "azure", gap: "yellow", unanswered: "red", before: "secondary", empty: "secondary", refused: "secondary" };

/**
 * Shows the visitors in an element; the newest one is unfolded.
 *
 * @param {HTMLElement} listElement where the list goes
 * @param {object[]} callRowList the calls, newest first
 * @param {boolean} isEveryone whether everyone's calls are shown
 * @param {{onVisitor: (visitorDict: object) => void, onSession: (sessionDict: object) => void, onCall: (callRow: object) => void}} pickHandlerDict what a click on each does
 * @returns {void}
 */
export function showVisitorList(listElement, callRowList, isEveryone, { onVisitor, onSession, onCall }) {
  const visitorElementList = getVisitorList(callRowList).map((visitorDict, visitorIndexInteger) => {
    const { visitorKeyString, sessionList } = visitorDict;
    const { labelString: kindString, isBot } = getVisitorKindDict(visitorDict.callRowList[0]);
    const { cityString, countryString } = visitorDict.callRowList[0];
    const titleElement = getParentElement("strong", "", [getVisitorLabelString(visitorKeyString, isEveryone)]);
    const tagListElement = getParentElement("span", "tags", [getElement("span", `badge ${isBot ? "bg-orange-lt" : "bg-blue-lt"}`, kindString), ...getCallKindCountList(visitorDict.callRowList).map(getCallKindTagElement)]);
    const detailString = [[cityString, countryString].filter(Boolean).join(", "), getCountString(sessionList.length, "session"), getTimeString(visitorDict.callRowList[0].createdAtString)].filter(Boolean).join(" · ");
    return getFoldElement("visitor", [titleElement, tagListElement, getElement("span", "text-secondary", detailString)], () => onVisitor(visitorDict), visitorIndexInteger === 0,
      sessionList.map((sessionDict, sessionIndexInteger) => getSessionElement(sessionDict, sessionIndexInteger === 0, { onSession, onCall })));
  });
  listElement.replaceChildren(...visitorElementList);
}

/**
 * Marks the picked entry of the list and unmarks the others.
 *
 * @param {HTMLElement} listElement the list
 * @param {HTMLElement|null} pickedElement the entry's button, or null for none
 * @returns {void}
 */
export function markPicked(listElement, pickedElement) {
  listElement.querySelectorAll(".entry").forEach((entryElement) => {
    entryElement.classList.toggle("active", entryElement === pickedElement);
    entryElement.setAttribute("aria-pressed", entryElement === pickedElement);
  });
}

function getCallKindTagElement({ kindString, labelString, callInteger }) {
  return getElement("span", `badge bg-${CALL_KIND_COLOR_DICT[kindString]}-lt`, callInteger > 1 ? `${labelString} ×${callInteger}` : labelString);
}

function getSessionElement(sessionDict, isOpen, { onSession, onCall }) {
  const { callRowList, clientNameString } = sessionDict;
  const detailString = [getTimeString(callRowList.at(-1).createdAtString), clientNameString, getCountString(callRowList.length, "prompt")].filter(Boolean).join(" · ");
  return getFoldElement("session", [getElement("span", "", getSessionPurposeString(callRowList)), getElement("span", "text-secondary", detailString)], () => onSession(sessionDict), isOpen,
    callRowList.map((callRow) => getButtonElement("entry prompt", [getElement("span", "prompt-text", getPromptLabelString(callRow)), getElement("span", "text-secondary", getCallDetailString(callRow))], () => onCall(callRow))));
}

function getFoldElement(classString, childList, onPick, isOpen, contentElementList) {
  const contentElement = getParentElement("div", "", contentElementList);
  const foldButton = getButtonElement("fold", [], () => setOpen(contentElement.hidden));
  foldButton.setAttribute("aria-label", "Show or hide what's inside");
  const pickButton = getButtonElement("entry", childList, () => { setOpen(true); onPick(); });
  setOpen(isOpen);
  return getParentElement("div", classString, [getParentElement("div", "entry-row", [foldButton, pickButton]), contentElement]);

  function setOpen(isNowOpen) {
    contentElement.hidden = !isNowOpen;
    foldButton.textContent = isNowOpen ? "▾" : "▸";
    foldButton.setAttribute("aria-expanded", isNowOpen);
  }
}
