// The account menu at the top right of every page: login_signup when signed out; once signed in, the username, which opens the account's options.
const accountMenuElement = document.createElement("nav");
accountMenuElement.className = "account-menu";
document.body.prepend(accountMenuElement);
fetch("/api/me").then((response) => response.ok ? response.json() : null).then(showAccountMenu);

/**
 * Shows the menu for a signed-in or signed-out visitor.
 *
 * @param {{usernameString: string}|null} meDict the signed-in account from /api/me, or null when signed out
 */
function showAccountMenu(meDict) {
  if (!meDict) {
    accountMenuElement.innerHTML = '<a href="/account">login_signup</a>';
    return;
  }
  accountMenuElement.innerHTML = '<details><summary></summary><a href="/account">account</a><a href="/account#chat">talk to agent</a>'
    + '<a href="/account#usage">usage</a><a href="/account#key">anthropic key</a><button type="button">logout</button></details>';
  accountMenuElement.querySelector("summary").textContent = meDict.usernameString;
  accountMenuElement.querySelector("button").addEventListener("click", logOut);
  accountMenuElement.querySelectorAll("a").forEach((linkElement) => linkElement.addEventListener("click", () => { accountMenuElement.querySelector("details").open = false; }));
}

async function logOut() {
  await fetch("/api/logout", { method: "POST" });
  location.reload();
}
