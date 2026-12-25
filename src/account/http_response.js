// Small HTTP helpers shared by the account routes: one cookie, a redirect, a JSON response.

/**
 * Reads one cookie from a request.
 *
 * @param {Request} request the HTTP request
 * @param {string} cookieNameString the cookie's name
 * @returns {string|null} its value, or null when it is not sent
 */
export function getCookieString(request, cookieNameString) {
  return (request.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${cookieNameString}=([\\w.%-]+)`))?.[1] || null;
}

/**
 * Redirects the browser, uncached.
 *
 * @param {string} locationString where to go
 * @param {...string} cookieStringList Set-Cookie values to send along
 * @returns {Response} a 302
 */
export function getRedirectResponse(locationString, ...cookieStringList) {
  const redirectHeaders = new Headers({ Location: locationString, "Cache-Control": "no-store" });
  for (const cookieString of cookieStringList) redirectHeaders.append("Set-Cookie", cookieString);
  return new Response(null, { status: 302, headers: redirectHeaders });
}

/**
 * Answers with JSON, uncached.
 *
 * @param {object} bodyDict the body
 * @param {number} [statusInteger] the HTTP status, 200 by default
 * @param {object} [headerDict] more headers, e.g. Set-Cookie
 * @returns {Response} the response
 */
export function getJsonResponse(bodyDict, statusInteger = 200, headerDict = {}) {
  return new Response(JSON.stringify(bodyDict), { status: statusInteger, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headerDict } });
}
