// Hit counter: every HTML page view is one data point in STATS_ANALYTICS (<agent dataset>_stats), for Grafana.
// index1 = path; blob1 = "page_view", blob2 = path, blob3 = referrer host (empty when direct), blob4 = country, blob5 = notrack for our own visits
// (else tracked), blob6 = bot or person (from the user agent); double1 = status. Count with SUM(_sample_interval).
const BOT_USER_AGENT_REGEX = /bot|crawl|spider|slurp|preview|fetch|curl|wget|python|headless|scrapy|httpclient|^$/i;

/**
 * Adds one page view to the STATS_ANALYTICS dataset; does nothing where the binding is absent (local tests).
 *
 * @param {object} env Worker env with the STATS_ANALYTICS binding
 * @param {Request} request the page request
 * @param {Response} response the page response
 * @param {boolean} isNotrack whether the visit is ours
 */
export function addPageViewDataPoint(env, request, response, isNotrack) {
  const pathString = new URL(request.url).pathname;
  env.STATS_ANALYTICS?.writeDataPoint({
    indexes: [pathString],
    blobs: ["page_view", pathString, getReferrerHostString(request), request.cf?.country || "", isNotrack ? "notrack" : "tracked", getVisitorTypeString(request)],
    doubles: [response.status],
  });
}

function getReferrerHostString(request) {
  try {
    return new URL(request.headers.get("referer")).hostname;
  } catch {
    return "";
  }
}

function getVisitorTypeString(request) {
  return BOT_USER_AGENT_REGEX.test(request.headers.get("user-agent") || "") ? "bot" : "person";
}
