// Guesses what a visitor is from what every request says about itself. No DOM, so it can be tested.
const BOT_REGEX = /bot|crawl|spider|slurp|probe|scan|preview|headless|scrapy|free-test/i;
const SCRIPT_REGEX = /curl|wget|python|node|httpclient|go-http|^$/i;
const BROWSER_REGEX = /^Mozilla\//;
const DATA_CENTER_REGEX = /google|amazon|microsoft|oracle|digitalocean|hetzner|ovh|linode|akamai|alibaba|tencent|contabo|vultr|cloud|hosting|datacenter|data center|palo alto networks|hostroyale|logicweb|m247/i;
const CLAUDE_REGEX = /^anthropic/i;

/**
 * Guesses what a visitor is, and says why.
 *
 * @param {{visitorKeyString: string, userAgentString: string, organizationString: string, clientNameString: string, isNotrackInteger: number}} callerDict what the visitor's newest request said
 * @returns {{labelString: string, reasonString: string, isBot: boolean}} a short label, the reason in a sentence, and whether it's likely a bot
 */
export function getVisitorKindDict({ visitorKeyString, userAgentString, organizationString, clientNameString, isNotrackInteger }) {
  if (visitorKeyString.startsWith("user:")) return getKindDict("Account", "Signed in, so every call is surely theirs.");
  if (isNotrackInteger) return getKindDict("Our own test", "Sent by our own scripts, which mark their calls.");
  if (BOT_REGEX.test(userAgentString)) return getKindDict("Bot", `It says so in its name: ${userAgentString}`, true);
  if (CLAUDE_REGEX.test(organizationString)) return getKindDict("Claude's website or app", "Many people share these servers, so one person can look like several, and several like one.");
  if (BROWSER_REGEX.test(userAgentString) && DATA_CENTER_REGEX.test(organizationString)) return getKindDict("Likely bot", `It calls itself a browser but runs in a data center: ${organizationString}.`, true);
  if (clientNameString) return getKindDict("Coding agent", `It introduced itself as ${clientNameString}.`);
  if (SCRIPT_REGEX.test(userAgentString)) return getKindDict("Script", "A command-line tool, such as our review hook or a CI job.");
  return getKindDict("Visitor", BROWSER_REGEX.test(userAgentString) ? "A browser on an ordinary network." : "Nothing says what it is.");
}

function getKindDict(labelString, reasonString, isBot = false) {
  return { labelString, reasonString, isBot };
}
