// Hit counter: one STATS_ANALYTICS data point per page view, with our own visits and bots marked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addPageViewDataPoint } from "../src/stats/page_views.js";

test("a page view records path, referrer host, notrack and person or bot", () => {
  const dataPointList = [];
  const env = { STATS_ANALYTICS: { writeDataPoint: (dataPoint) => dataPointList.push(dataPoint) } };
  const personRequest = new Request("https://theboringcode.dev/graph", { headers: { Referer: "https://news.ycombinator.com/item?id=1", "User-Agent": "Mozilla/5.0 (Macintosh)" } });
  addPageViewDataPoint(env, personRequest, new Response("", { status: 200 }), false);
  addPageViewDataPoint(env, new Request("https://theboringcode.dev/", { headers: { "User-Agent": "Googlebot/2.1" } }), new Response("", { status: 200 }), true);
  assert.deepEqual(dataPointList[0], { indexes: ["/graph"], blobs: ["page_view", "/graph", "news.ycombinator.com", "", "tracked", "person"], doubles: [200] });
  assert.deepEqual(dataPointList[1].blobs.slice(2), ["", "", "notrack", "bot"]);
  assert.doesNotThrow(() => addPageViewDataPoint({}, personRequest, new Response(""), false));
});
