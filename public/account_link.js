// The account link at the top right of every page: login_signup when signed out, the username once signed in; both open /account.
const accountLinkElement = Object.assign(document.createElement("a"), { className: "account-link", href: "/account" });
document.body.prepend(accountLinkElement);
fetch("/api/me").then((accountResponse) => accountResponse.ok ? accountResponse.json() : null).then(showAccountLink);

/**
 * Shows the link for a signed-in or signed-out visitor.
 *
 * @param {{usernameString: string}|null} meDict the signed-in account from /api/me, or null when signed out
 */
function showAccountLink(meDict) {
  accountLinkElement.textContent = meDict ? meDict.usernameString : "login_signup";
}
