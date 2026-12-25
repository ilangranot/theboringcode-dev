// The Admins tab on /decisions, which only the owner gets: every account, and a button to make it an admin or take that back.
import { getTimeString } from "./decision_labels.mjs";
import { getButtonElement, getElement, getParentElement } from "./page_element.mjs";

/**
 * Loads the accounts and shows them.
 *
 * @param {HTMLElement} rowsElement the table body
 * @param {HTMLElement} messageElement where an error goes
 * @returns {Promise<void>}
 */
export async function showAdminList(rowsElement, messageElement) {
  const accountListResponse = await fetch("/api/accounts").catch(() => null);
  if (!accountListResponse?.ok) return showMessage(messageElement, "The accounts couldn't be loaded. Reload the page to try again.");
  showMessage(messageElement, "");
  const { accountList } = await accountListResponse.json();
  rowsElement.replaceChildren(...accountList.map((accountDict) => getAccountRowElement(accountDict, (isAdmin) => setAdmin(accountDict, isAdmin))));

  async function setAdmin({ idInteger, usernameString }, isAdmin) {
    if (isAdmin && !window.confirm(`Make ${usernameString} an admin? They will be able to read everyone's messages and TBC's answers.`)) return;
    const putResponse = await fetch("/api/admin", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userIdInteger: idInteger, isAdmin }) }).catch(() => null);
    if (!putResponse?.ok) return showMessage(messageElement, `${usernameString} wasn't changed. Try again.`);
    await showAdminList(rowsElement, messageElement);
  }
}

function getAccountRowElement({ idInteger, usernameString, signUpString, isOwner, isAdmin }, onSetAdmin) {
  const roleElement = getElement("span", `badge ${isAdmin ? "bg-yellow-lt" : "bg-secondary-lt"}`, getRoleString(isOwner, isAdmin));
  const actionList = isOwner ? [] : [getButtonElement("btn btn-sm", [isAdmin ? "Remove admin" : "Make admin"], () => onSetAdmin(!isAdmin))];
  return getParentElement("tr", "", [[`Account ${idInteger}`], [usernameString], [getTimeString(signUpString)], [roleElement], actionList].map((childList) => getParentElement("td", "", childList)));
}

function getRoleString(isOwner, isAdmin) {
  if (isOwner) return "Owner";
  return isAdmin ? "Admin" : "User";
}

function showMessage(messageElement, textString) {
  messageElement.hidden = !textString;
  messageElement.textContent = textString;
}
