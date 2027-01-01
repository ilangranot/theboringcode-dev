// What the MCP Worker (github.com/ilangranot/theboringcode-mcp) asks this one, over a Service Binding that the internet can't reach.
// Accounts, their connections and every secret stay here; the MCP Worker gets only what one call needs.
import { WorkerEntrypoint } from "cloudflare:workers";
import { getJiraIssueString } from "../agent/jira_issue.js";
import { getVisitorKeyString } from "../session_log/visitor_key.js";
import { getAccountDictByUserId, getUserIdIntegerByReviewToken } from "./account_routes.js";
import { getAuthorizationServer } from "./authorization_server.js";
import { getUserAccessTokenString } from "./github_app.js";

/** The account side of theboringcode.dev, as RPC methods. */
export class AccountService extends WorkerEntrypoint {
  /**
   * Checks an MCP access token.
   *
   * @param {string} resourceString the resource it was sent to, e.g. https://mcp.theboringcode.dev/mcp/account
   * @param {string} tokenString the bearer token
   * @returns {Promise<object|null>} what the token allows, with props.userIdInteger; null when it isn't valid for that resource
   */
  validateToken(resourceString, tokenString) {
    return getAuthorizationServer(this.env).validateToken(resourceString, tokenString, this.env);
  }

  /**
   * Loads a signed-in account with the key its calls run on.
   *
   * @param {number} userIdInteger the user's id
   * @returns {Promise<{userIdInteger: number, usernameString: string, apiKeyString: string|null, trialApiKeyString: string|null}|null>} the account, or null if it was deleted
   */
  getAccountDict(userIdInteger) {
    return getAccountDictByUserId(this.env, userIdInteger);
  }

  /**
   * Finds the account a review token belongs to.
   *
   * @param {string} tokenString the token the hook or the GitHub Action sent to /review
   * @returns {Promise<number|null>} the user's id, or null when no account has this token
   */
  getUserIdIntegerByReviewToken(tokenString) {
    return getUserIdIntegerByReviewToken(this.env, tokenString);
  }

  /**
   * Gets our own Anthropic key, which anonymous calls run on.
   *
   * @returns {string|null} the key, or null when none is set
   */
  getAnonymousApiKeyString() {
    return this.env.ANTHROPIC_API_KEY ?? null;
  }

  /**
   * Gets our Amazon Bedrock key, which every call we pay for runs on when models.json picks the model.
   *
   * @returns {string|null} the key, or null when none is set
   */
  getBedrockApiKeyString() {
    return this.env.BEDROCK_API_KEY ?? null;
  }

  /**
   * Gets a GitHub token that reads the private repositories a user connected.
   *
   * @param {number} userIdInteger the user's id
   * @returns {Promise<string|null>} the token, or null when GitHub isn't connected
   */
  getGithubAccessTokenString(userIdInteger) {
    return getUserAccessTokenString(this.env, userIdInteger);
  }

  /**
   * Reads one Jira story with a user's connection.
   *
   * @param {number} userIdInteger the user's id
   * @param {string} issueKeyString e.g. IC-26
   * @returns {Promise<string>} the story as plain text; empty when it can't be read
   */
  getJiraIssueString(userIdInteger, issueKeyString) {
    return getJiraIssueString(this.env, userIdInteger, issueKeyString);
  }

  /**
   * Gets the key that groups one visitor's requests in session_log.
   *
   * @param {Request} request the visitor's request; only its IP and user agent are read
   * @param {number|null} userIdInteger the signed-in user's id, or null when anonymous
   * @returns {Promise<string|null>} the key, or null when there is no IP or no secret to hash it with
   */
  getVisitorKeyString(request, userIdInteger) {
    return getVisitorKeyString(this.env, request, userIdInteger);
  }
}
