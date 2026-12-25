// The History tab on /decisions: a plain log of what callers and TBC wrote, the oldest at the top, like a chat. It opens at the newest.
import { getMessageList } from "./history_messages.mjs";
import { getElement, getParentElement } from "./page_element.mjs";

const EMPTY_STRING = "No messages in this view. Messages and answers are kept for 30 days.";
const FAILED_STRING = "The history couldn't be loaded. Reload the page to try again.";

/** The log, with a button that loads older messages. */
export class HistoryLog {
  #logElement;
  #olderButton;
  #filterDict = {};
  #exchangeRowList = [];

  /**
   * @param {HTMLElement} logElement where the messages go; it scrolls
   * @param {HTMLButtonElement} olderButton loads the messages before the first one shown
   */
  constructor(logElement, olderButton) {
    this.#logElement = logElement;
    this.#olderButton = olderButton;
    olderButton.addEventListener("click", () => this.#addOlder());
  }

  /**
   * Loads the newest messages.
   *
   * @param {{queryString: string, isEveryone: boolean}} filterDict the filters as a query string, and whether everyone's messages are asked for
   * @returns {Promise<void>}
   */
  async show(filterDict) {
    this.#filterDict = filterDict;
    this.#exchangeRowList = [];
    this.#olderButton.hidden = true;
    this.#logElement.textContent = "Loading…";
    if (await this.#addPage("")) this.#logElement.scrollTop = this.#logElement.scrollHeight;
  }

  async #addOlder() {
    this.#olderButton.disabled = true;
    const { scrollHeight, scrollTop } = this.#logElement;
    if (await this.#addPage(`&before=${this.#exchangeRowList.at(-1).idInteger}`)) this.#logElement.scrollTop = scrollTop + this.#logElement.scrollHeight - scrollHeight;
    this.#olderButton.disabled = false;
  }

  // Tells whether the page was shown; one that arrives after the filters changed is dropped.
  async #addPage(beforeString) {
    const filterDict = this.#filterDict;
    const historyResponse = await fetch(`/api/decisions/history?${filterDict.queryString}${beforeString}`).catch(() => null);
    const pageDict = historyResponse?.ok ? await historyResponse.json() : null;
    if (filterDict !== this.#filterDict) return false;
    if (!pageDict) {
      this.#logElement.textContent = FAILED_STRING;
      return false;
    }
    this.#exchangeRowList.push(...pageDict.exchangeRowList);
    this.#olderButton.hidden = !pageDict.isMoreLeft;
    const messageElementList = getMessageList(this.#exchangeRowList, filterDict.isEveryone).map(getMessageElement);
    this.#logElement.replaceChildren(...(messageElementList.length ? messageElementList : [EMPTY_STRING]));
    return true;
  }
}

function getMessageElement({ timeString, isTbc, senderString, detailString, textString }) {
  const timeElement = Object.assign(getElement("time", "text-secondary", getLogTimeString(timeString)), { dateTime: timeString });
  const senderElement = getParentElement("div", "", [getElement("span", `badge ${isTbc ? "bg-yellow-lt" : "bg-blue-lt"}`, senderString), getElement("div", "text-secondary small", detailString)]);
  return getParentElement("div", "log-line", [timeElement, senderElement, getElement("div", "log-text", textString)]);
}

function getLogTimeString(isoString) {
  return new Date(isoString).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}
