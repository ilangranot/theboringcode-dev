// The "About this view" card on /decisions: why calls are or aren't there, and what became of each; a click on a kind shows only those.
import { getCallKindCountList, getCountString, getTimeString } from "./decision_labels.mjs";
import { getButtonElement, getElement } from "./page_element.mjs";

/**
 * Explains in sentences what the view shows and what it can't.
 *
 * @param {{isAdmin: boolean, factDict: object}} resultDict the answer of /api/decisions
 * @param {{isEveryone: boolean, isTestsShown: boolean}} filterDict what the filters are set to
 * @returns {string[]} one sentence or two per fact
 */
export function getViewFactList({ isAdmin, factDict }, { isEveryone, isTestsShown }) {
  const { graphStartString, myCallInteger, myLastCallString, myCallSinceGraphInteger, testCallInteger } = factDict;
  return [
    graphStartString ? `The decision graph went live on ${getTimeString(graphStartString)}. Older calls have no path, and their prompt texts weren't kept.` : "The decision graph hasn't decided anything yet.",
    myCallInteger ? `Your last signed-in prompt was on ${getTimeString(myLastCallString)}. You sent ${getCountString(myCallInteger, "prompt")} in all, ${myCallSinceGraphInteger} of them since the graph went live.` : "You haven't sent a prompt while signed in yet.",
    "Only prompts sent through your account count as yours. An agent that isn't signed in shows up as a visitor.",
    isAdmin && testCallInteger && !(isEveryone && isTestsShown) && `${getCountString(testCallInteger, "test call")} of ours in this period ${testCallInteger === 1 ? "is" : "are"} hidden, because our scripts don't sign in. To see them, pick "Everyone's prompts" and tick "Our own tests".`,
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
  const kindCountList = [{ kindString: "", labelString: "All", callInteger: callRowList.length }, ...getCallKindCountList(callRowList)];
  kindListElement.replaceChildren(...kindCountList.map(({ kindString, labelString, callInteger }) => {
    const kindButton = getButtonElement(`btn btn-sm${kindString === pickedKindString ? " active" : ""}`, [`${labelString}: ${callInteger}`], () => onPickKind(kindString));
    kindButton.setAttribute("aria-pressed", kindString === pickedKindString);
    return kindButton;
  }));
}
