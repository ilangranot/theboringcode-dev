// The Grafana dashboard JSON: panels don't overlap, every panel says what it answers, and the "Does TBC help?" panels count reviews only (in the stats dataset; the agent dataset's double2 is output tokens).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboardDict = JSON.parse(readFileSync(new URL("../analytics/grafana_dashboard.json", import.meta.url)));

test("no two panels overlap on the grid", () => {
  const gridList = dashboardDict.panels.map((panel) => ({ id: panel.id, ...panel.gridPos }));
  for (const [index, first] of gridList.entries()) {
    for (const second of gridList.slice(index + 1)) {
      const isOverlapping = first.x < second.x + second.w && second.x < first.x + first.w && first.y < second.y + second.h && second.y < first.y + first.h;
      assert.ok(!isOverlapping, `panels ${first.id} and ${second.id} overlap`);
    }
  }
});

test("every chart has a description, and every review panel on the stats dataset counts only reviews (blob11 not empty)", () => {
  for (const panel of dashboardDict.panels.filter((panel) => panel.targets)) {
    assert.ok(panel.description, `panel ${panel.id} has no description`);
    for (const target of panel.targets.filter((target) => /_stats\b/.test(target.query) && /blob11|double2/.test(target.query))) assert.match(target.query, /blob11 != ''/, `panel ${panel.id}`);
  }
});
