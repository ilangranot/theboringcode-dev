// What the private stats routes (/api/stats/*, for Grafana) share: the bearer token and the days asked for.
import { getJsonResponse } from "../account/http_response.js";

const DEFAULT_DAY_INTEGER = 30;
const MAX_DAY_INTEGER = 365;
const DAY_MILLISECOND_INTEGER = 24 * 60 * 60 * 1000;
const BEARER_PREFIX_STRING = "Bearer ";

/**
 * Reads what a stats request asks for, or refuses it.
 *
 * @param {Request} request the HTTP request, with ?days= and a bearer token
 * @param {object} workerEnvironment Worker env with STATS_API_TOKEN; without it the stats routes don't exist
 * @returns {Promise<{refusedResponse?: Response, startString?: string}>} a 400, 401 or 404 to answer with, or the ISO time the asked days start at
 */
export async function getStatsRequestDict(request, workerEnvironment) {
  if (!workerEnvironment.STATS_API_TOKEN) return { refusedResponse: getJsonResponse({ errorString: "Not found." }, 404) };
  if (!(await isTokenMatching(getBearerTokenString(request), workerEnvironment.STATS_API_TOKEN))) return { refusedResponse: getJsonResponse({ errorString: "Unauthorized." }, 401) };
  const dayInteger = getDayIntegerFrom(new URL(request.url).searchParams.get("days"));
  if (dayInteger === null) return { refusedResponse: getJsonResponse({ errorString: `days: a whole number from 1 to ${MAX_DAY_INTEGER}.` }, 400) };
  return { startString: new Date(Date.now() - dayInteger * DAY_MILLISECOND_INTEGER).toISOString() };
}

/**
 * Reads a request's bearer token.
 *
 * @param {Request} request the HTTP request
 * @returns {string} the token, or "" without one
 */
export function getBearerTokenString(request) {
  const headerString = request.headers.get("authorization") || "";
  return headerString.startsWith(BEARER_PREFIX_STRING) ? headerString.slice(BEARER_PREFIX_STRING.length) : "";
}

async function isTokenMatching(tokenString, expectedTokenString) {
  const givenHashByteArray = await getHashByteArray(tokenString);
  const expectedHashByteArray = await getHashByteArray(expectedTokenString);
  let differenceInteger = 0;
  for (let indexInteger = 0; indexInteger < expectedHashByteArray.length; indexInteger++) {
    differenceInteger |= givenHashByteArray[indexInteger] ^ expectedHashByteArray[indexInteger];
  }
  return differenceInteger === 0;
}

async function getHashByteArray(textString) {
  const hashBuffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(textString));
  return new Uint8Array(hashBuffer);
}

function getDayIntegerFrom(dayString) {
  if (dayString === null) return DEFAULT_DAY_INTEGER;
  if (!/^\d+$/.test(dayString)) return null;
  const dayInteger = Number(dayString);
  return dayInteger < 1 || dayInteger > MAX_DAY_INTEGER ? null : dayInteger;
}
