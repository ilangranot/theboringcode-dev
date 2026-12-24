// The "About this view" card on /decisions: why calls are or aren't there, and what became of each; a click on a kind shows only those.
import { CALL_KIND_LABEL_DICT, getCallKindString, getCountString, getTimeString } from "./decision_labels.mjs";
import { getButtonElement, getElement } from "./page_element.mjs";

/**
 * Explains in sentences what the view shows and what it can't.
 *
 * @param {{isOwner: boolean, factDict: object}} resultDict the answer of /api/decisions
 * @param {{isEveryone: boolean, isTestsShown: boolean}} filterDict what the filters are set to
 * @returns {string[]} one sentence or two per fact
 */
export function getViewFactList({ isOwner, factDict }, { isEveryone, isTestsShown }) {
  const { graphStartString, myCallInteger, myLastCallString, myCallSinceGraphInteger, testCallInteger } = factDict;
  return [
    graphStartString ? `The decision graph went live on ${getTimeString(graphStartString)}. Older calls have no path, and their prompt texts weren't kept.` : "The decision graph hasn't decided anything yet.",
    myCallInteger ? `Your last signed-in prompt was on ${getTimeString(myLastCallString)}. You sent ${getCountString(myCallInteger, "prompt")} in all, ${myCallSinceGraphInteger} of them since the graph went live.` : "You haven't sent a prompt while signed in yet.",
    "Only prompts sent through your account count as yours. An agent that isn't signed in shows up as a visitor.",
    isOwner && testCallInteger && !(isEveryone && isTestsShown) && `${getCountString(testCallInteger, "test call")} of ours in this period ${testCallInteger === 1 ? "is" : "are"} hidden, because our scripts don't sign in. To see them, pick "Everyone's prompts" and tick "Our own tests".`,
  ].filter(Boolean);
}

/**
 * Shows the facts and a button per kind of call.
 *
 * @param {{factListElement: HTMLElement, kindListElement: HTMLElement}} elementDict where they go
 * @param {string[]} factList the sentences, from getViewFactList
 * @param {object[]} callRowList every call loaded
 * @param {string} pickedKindString the kind shown now; empty for all
 * @param {(kindString: string) => void} onPickKind what a click on a kind does; gets "" for all
 * @returns {void}
 */
export function showViewFacts({ factListElement, kindListElement }, factList, callRowList, pickedKindString, onPickKind) {
  factListElement.replaceChildren(...factList.map((factString) => getElement("li", "", factString)));
  const callRowListByKindDict = Object.groupBy(callRowList, getCallKindString);
  const kindList = [["", "All", callRowList.length], ...Object.entries(CALL_KIND_LABEL_DICT).map(([kindString, labelString]) => [kindString, labelString, callRowListByKindDict[kindString]?.length ?? 0])];
  kindListElement.replaceChildren(...kindList.filter(([kindString, , countInteger]) => !kindString || countInteger).map(([kindString, labelString, countInteger]) => {
    const kindButton = getButtonElement(`btn btn-sm${kindString === pickedKindString ? " active" : ""}`, [`${labelString}: ${countInteger}`], () => onPickKind(kindString));
    kindButton.setAttribute("aria-pressed", kindString === pickedKindString);
    return kindButton;
  }));
}
