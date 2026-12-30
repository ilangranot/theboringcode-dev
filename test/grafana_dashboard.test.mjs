// The Grafana dashboard JSON: panels don't overlap, every chart says what it answers, and the "Does TBC help?" panels count reviews only
// (in the stats dataset; the agent dataset's double2 is output tokens).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboardDict = JSON.parse(readFileSync(new URL("../analytics/grafana_dashboard.json", import.meta.url)));
const chartDictList = dashboardDict.panels.filter((panelDict) => panelDict.targets);

test("no two panels overlap on the grid", () => {
  const gridDictList = dashboardDict.panels.map((panelDict) => ({ id: panelDict.id, ...panelDict.gridPos }));
  for (const [indexInteger, firstGridDict] of gridDictList.entries()) {
    for (const secondGridDict of gridDictList.slice(indexInteger + 1)) {
      const isOverlapping = firstGridDict.x < secondGridDict.x + secondGridDict.w && secondGridDict.x < firstGridDict.x + firstGridDict.w
        && firstGridDict.y < secondGridDict.y + secondGridDict.h && secondGridDict.y < firstGridDict.y + firstGridDict.h;
      assert.ok(!isOverlapping, `panels ${firstGridDict.id} and ${secondGridDict.id} overlap`);
    }
  }
});

test("every chart has a description", () => {
  for (const panelDict of chartDictList) assert.ok(panelDict.description, `panel ${panelDict.id} has no description`);
});

test("every review panel on the stats dataset counts only reviews (blob11 not empty)", () => {
  for (const panelDict of chartDictList) {
    for (const targetDict of panelDict.targets.filter((targetDict) => /_stats\b/.test(targetDict.query) && /blob11|double2/.test(targetDict.query))) {
      assert.match(targetDict.query, /blob11 != ''/, `panel ${panelDict.id}`);
    }
  }
});

test("our own traffic is only in the Synthetics section, the last one", () => {
  const syntheticsRowDict = dashboardDict.panels.findLast((panelDict) => panelDict.type === "row");
  assert.match(syntheticsRowDict.title, /^Synthetics/);
  for (const { id: panelIdInteger, gridPos: gridDict, targets: targetDictList } of chartDictList) {
    for (const { query: queryString } of targetDictList.filter(({ query }) => query && !/blob1 = 'registered_users'/.test(query))) {
      const isSynthetics = gridDict.y > syntheticsRowDict.gridPos.y;
      assert.equal(/blob5 = 'notrack'/.test(queryString), isSynthetics, `panel ${panelIdInteger}`);
      if (!isSynthetics) assert.match(queryString, /_stats\b/.test(queryString) ? /blob5 = 'tracked' AND blob10 != 'user:1'/ : /blob5 = 'tracked'/, `panel ${panelIdInteger}`);
    }
  }
});
