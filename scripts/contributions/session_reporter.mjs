// How the runner talks to the site: it claims a session with GitHub's own signed token, then reports with that session's token.
const REPORT_MILLISECOND_INTEGER = 20000;

/**
 * Claims the next queued session.
 *
 * @param {string} siteOriginString the site, e.g. https://theboringcode.dev
 * @returns {Promise<object|null>} the session, or null when nothing may start now
 * @throws {Error} if the site refuses this run
 */
export async function getClaimedSessionDict(siteOriginString) {
  const claimResponse = await fetch(`${siteOriginString}/api/runner/claim`, { method: "POST", headers: { Authorization: `Bearer ${await getGithubTokenString(siteOriginString)}` } });
  if (!claimResponse.ok) throw new Error(`claim: ${claimResponse.status} ${await claimResponse.text()}`);
  const { sessionDict, reasonString } = await claimResponse.json();
  if (!sessionDict) console.log(reasonString);
  return sessionDict;
}

/** Tells the site how one session goes, and learns from it when to stop. */
export class SessionReporter {
  #siteOriginString;
  #runnerTokenString;
  #activityString = "Starting";
  #reportTimer;

  /**
   * @param {string} siteOriginString the site
   * @param {string} runnerTokenString the session's reporting token
   */
  constructor(siteOriginString, runnerTokenString) {
    this.#siteOriginString = siteOriginString;
    this.#runnerTokenString = runnerTokenString;
  }

  /**
   * Sets what the session is doing; the next report sends it.
   *
   * @param {string} activityString a short line, e.g. "Running the tests"
   * @returns {void}
   */
  setActivity(activityString) {
    this.#activityString = activityString;
  }

  /**
   * Reports every 20 seconds until the result is sent.
   *
   * @param {() => void} onStop called once when an admin stopped the session
   * @returns {void}
   */
  startReporting(onStop) {
    this.#reportTimer = setInterval(async () => {
      const progressResponse = await this.#getSentResponse("progress", { activityString: this.#activityString }).catch(() => null);
      if (progressResponse?.status !== 401) return;
      clearInterval(this.#reportTimer);
      onStop();
    }, REPORT_MILLISECOND_INTEGER);
  }

  /**
   * Sends how the session ended. The site compares the two sessions before it answers, which can take a few minutes.
   *
   * @param {object} resultDict isFinished, and the result or a summary of what went wrong
   * @returns {Promise<void>}
   */
  async sendResult(resultDict) {
    clearInterval(this.#reportTimer);
    const finishResponse = await this.#getSentResponse("finish", resultDict);
    if (!finishResponse.ok) console.log(`the result was not taken: ${finishResponse.status}`);
  }

  #getSentResponse(actionString, bodyDict) {
    return fetch(`${this.#siteOriginString}/api/runner/${actionString}`, { method: "POST", headers: { Authorization: `Bearer ${this.#runnerTokenString}`, "Content-Type": "application/json" }, body: JSON.stringify(bodyDict) });
  }
}

async function getGithubTokenString(audienceString) {
  const tokenResponse = await fetch(`${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(audienceString)}`, { headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
  if (!tokenResponse.ok) throw new Error(`GitHub gave no identity token: ${tokenResponse.status}`);
  return (await tokenResponse.json()).value;
}
