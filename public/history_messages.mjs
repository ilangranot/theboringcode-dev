// The lines of the History tab on /decisions: who wrote what, and when. No DOM, so it can be tested.
import { getSenderLabelString, getVisitorLabelString } from "./decision_labels.mjs";

const NOT_KEPT_STRING = "(no answer is kept for this one)";
const NO_FINDINGS_STRING = "(nothing to report)";

/**
 * Turns exchanges into messages in the order they were written.
 *
 * @param {object[]} exchangeRowList the exchanges, from /api/decisions/history
 * @param {boolean} isEveryone whether everyone's are shown, so an account isn't simply "You"
 * @returns {Array<{timeString: string, isTbc: boolean, senderString: string, detailString: string, textString: string}>} the oldest first; timeString is an ISO time
 */
export function getMessageList(exchangeRowList, isEveryone) {
  return exchangeRowList.toReversed().flatMap((exchangeRow) => [getCallerMessageDict(exchangeRow, isEveryone), getTbcMessageDict(exchangeRow, isEveryone)])
    .sort((firstMessageDict, secondMessageDict) => firstMessageDict.timeString.localeCompare(secondMessageDict.timeString));
}

function getCallerMessageDict({ createdAtString, toolString, visitorKeyString, clientNameString, promptString }, isEveryone) {
  const detailString = [getVisitorLabelString(visitorKeyString, isEveryone), clientNameString].filter(Boolean).join(" · ");
  return { timeString: createdAtString, isTbc: false, senderString: getSenderLabelString(toolString), detailString, textString: promptString };
}

function getTbcMessageDict({ createdAtString, durationMillisecondInteger, visitorKeyString, answerString }, isEveryone) {
  const timeString = new Date(Date.parse(createdAtString) + durationMillisecondInteger).toISOString();
  return { timeString, isTbc: true, senderString: "TBC", detailString: isEveryone ? `to ${getVisitorLabelString(visitorKeyString, isEveryone)}` : "to you", textString: answerString === null ? NOT_KEPT_STRING : answerString || NO_FINDINGS_STRING };
}
